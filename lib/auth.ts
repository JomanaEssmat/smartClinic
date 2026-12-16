import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getUserById } from "./queries";
import type { Role, User } from "./types";

const SECRET = process.env.SESSION_SECRET || "smartclinic-demo-secret-change-me";
const COOKIE = "sc_session";

export function createToken(userId: string): string {
  const sig = createHmac("sha256", SECRET).update(userId).digest("hex");
  return `${Buffer.from(userId).toString("base64url")}.${sig}`;
}

export function verifyToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  try {
    const userId = Buffer.from(encoded, "base64url").toString("utf8");
    const expected = createHmac("sha256", SECRET).update(userId).digest("hex");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return userId;
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  const userId = verifyToken(token);
  if (!userId) return null;
  return getUserById(userId);
}

export async function setSessionCookie(userId: string): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, createToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "مدير النظام",
  manager: "مدير العيادة",
  reception: "الاستقبال",
  doctor: "طبيب",
};

export function can(role: Role | undefined, permission: "analytics" | "risk" | "settings" | "book" | "patients" | "doctors"): boolean {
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
    case "patients":
      return true;
    case "doctors":
      return true;
    default:
      return false;
  }
}
