import { NextRequest, NextResponse } from "next/server";
import { getDummyHash, verifyPassword } from "@/lib/password";
import { loginLockMinutes, recordLoginAttempt, requestMeta, startSession } from "@/lib/auth";
import { getUserForLogin, logAction, setUserPasswordHash } from "@/lib/queries";
import { hashPassword } from "@/lib/password";
import { jsonError, parseBody } from "@/lib/http";
import { loginSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const parsed = await parseBody(req, loginSchema);
  if (!parsed.ok) return parsed.response;
  const { email, password } = parsed.data;
  const { ip } = await requestMeta();

  const waitMinutes = await loginLockMinutes(email, ip);
  if (waitMinutes > 0) {
    const res = jsonError(`محاولات دخول فاشلة كثيرة. حاول مرة أخرى بعد ${waitMinutes} دقيقة.`, 429);
    res.headers.set("Retry-After", String(waitMinutes * 60));
    return res;
  }

  const user = await getUserForLogin(email);
  // Unknown emails still run a full hash check, so response time does not reveal which emails exist.
  const check = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  const ok = !!user && user.active && check.ok;
  await recordLoginAttempt(email, ip, ok);
  if (!ok) return jsonError("بيانات الدخول غير صحيحة", 401);

  if (check.needsRehash) await setUserPasswordHash(user.id, await hashPassword(password));

  await startSession(user.id);
  await logAction(user.id, user.name, user.role, "تسجيل دخول", "auth", user.id, "دخول ناجح إلى النظام");

  const { passwordHash: _hash, active: _active, ...safeUser } = user;
  return NextResponse.json({ ok: true, user: safeUser });
}
