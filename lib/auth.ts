/**
 * Authentication: server-side sessions, login rate limiting and role permissions.
 *
 * - The session cookie holds a random 256-bit token. The database stores only its
 *   SHA-256 hash, with an expiry, the device's user agent and IP.
 * - Logging out deletes the session row, so the token stops working everywhere.
 * - Sessions expire after SESSION_HOURS, whatever the browser does with the cookie.
 */
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { and, desc, eq, gt, gte, lt, ne, sql } from "drizzle-orm";
import { getDb } from "./db";
import { loginAttempts, sessions, users } from "./db/schema";
import type { Role, User } from "./types";

const COOKIE = "sc_session";
export const SESSION_HOURS = 8;

/** Lockout: this many failures from one IP for one email inside the window. */
const MAX_FAILURES_PER_ACCOUNT = 5;
/** Lockout: this many failures from one IP, any email, inside the window. */
const MAX_FAILURES_PER_IP = 30;
const LOCKOUT_MINUTES = 15;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function requestMeta(): Promise<{ ip: string; userAgent: string }> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ip: (forwarded || h.get("x-real-ip") || "").slice(0, 64),
    userAgent: (h.get("user-agent") ?? "").slice(0, 300),
  };
}

// ---------------- Sessions ----------------

/** Creates a session for the user and sets the cookie. */
export async function startSession(userId: string): Promise<void> {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000);
  const meta = await requestMeta();

  // Housekeeping: drop sessions that have already expired.
  await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
  await db.insert(sessions).values({
    id: hashToken(token),
    userId,
    expiresAt: expires.toISOString(),
    userAgent: meta.userAgent,
    ip: meta.ip,
  });

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

/** Deletes the current session (server side) and clears the cookie. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  }
  jar.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

/** Logs a user out of every device (password reset, deactivation). */
export async function revokeUserSessions(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

/** Logs a user out of every other device, keeping the current session (own password change). */
export async function revokeOtherSessions(userId: string): Promise<void> {
  const token = (await cookies()).get(COOKIE)?.value;
  const db = await getDb();
  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), token ? ne(sessions.id, hashToken(token)) : undefined));
}

/**
 * On the public demo (DEMO_MODE=true) the four demo accounts are shared by every
 * visitor, so nobody may change their password, role or status.
 */
export function isProtectedDemoUser(userId: string): boolean {
  return process.env.DEMO_MODE === "true" && ["u1", "u2", "u3", "u4"].includes(userId);
}

/** The signed-in user, or null. Cached for the duration of one request. */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const db = await getDb();
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      doctorId: users.doctorId,
      branchId: users.branchId,
      avatarColor: users.avatarColor,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, sql`now()`), eq(users.active, true)))
    .limit(1);
  return row ?? null;
});

// ---------------- Login rate limiting ----------------

/**
 * Returns the number of minutes the caller must wait, or 0 if they may try.
 * Counts recent failures for this email from this IP (since its last success),
 * and all recent failures from this IP.
 */
export async function loginLockMinutes(email: string, ip: string): Promise<number> {
  const db = await getDb();
  const since = sql`now() - make_interval(mins => ${LOCKOUT_MINUTES})`;

  const recent = await db
    .select({ success: loginAttempts.success, createdAt: loginAttempts.createdAt })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.email, email), eq(loginAttempts.ip, ip), gte(loginAttempts.createdAt, since)))
    .orderBy(desc(loginAttempts.createdAt))
    .limit(MAX_FAILURES_PER_ACCOUNT);
  const accountLocked =
    recent.length >= MAX_FAILURES_PER_ACCOUNT && recent.every((a) => !a.success);

  const [ipRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.ip, ip), eq(loginAttempts.success, false), gte(loginAttempts.createdAt, since)));
  const ipLocked = Number(ipRow?.c ?? 0) >= MAX_FAILURES_PER_IP;

  if (!accountLocked && !ipLocked) return 0;
  // Wait until the oldest failure that counts leaves the window.
  const oldest = accountLocked ? recent[recent.length - 1].createdAt : null;
  if (!oldest) return LOCKOUT_MINUTES;
  const elapsedMin = (Date.now() - new Date(oldest).getTime()) / 60_000;
  return Math.max(1, Math.ceil(LOCKOUT_MINUTES - elapsedMin));
}

export async function recordLoginAttempt(email: string, ip: string, success: boolean): Promise<void> {
  const db = await getDb();
  await db.insert(loginAttempts).values({ email, ip, success });
  // Keep the table small: attempts older than a day are no longer useful.
  if (Math.random() < 0.05) {
    await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, sql`now() - interval '1 day'`));
  }
}

// ---------------- Permissions ----------------

export const ROLE_LABEL: Record<Role, string> = {
  admin: "مدير النظام",
  manager: "مدير العيادة",
  reception: "الاستقبال",
  doctor: "طبيب",
};

export type Permission = "analytics" | "risk" | "settings" | "book" | "patients" | "doctors" | "users";

export function can(role: Role | undefined, permission: Permission): boolean {
  if (!role) return false;
  switch (permission) {
    case "analytics":
      return role === "admin" || role === "manager";
    case "risk":
      return role === "admin" || role === "manager" || role === "reception";
    case "settings":
      return role === "admin" || role === "manager";
    case "book":
      return role === "admin" || role === "manager" || role === "reception";
    case "users":
      return role === "admin";
    case "patients":
    case "doctors":
      return true;
    default:
      return false;
  }
}
