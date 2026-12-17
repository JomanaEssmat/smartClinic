import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, isProtectedDemoUser, revokeOtherSessions } from "@/lib/auth";
import { getUserPasswordHash, logAction, setUserPasswordHash } from "@/lib/queries";
import { hashPassword, verifyPassword } from "@/lib/password";
import { jsonError, parseBody } from "@/lib/http";
import { changePasswordSchema } from "@/lib/validation";

/** POST { currentPassword, newPassword } — any signed-in user changes their own password. */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return jsonError("غير مسجل الدخول", 401);
  if (isProtectedDemoUser(user.id)) return jsonError("لا يمكن تغيير كلمة مرور الحسابات الأساسية للعيادة", 403);

  const parsed = await parseBody(req, changePasswordSchema);
  if (!parsed.ok) return parsed.response;
  const { currentPassword, newPassword } = parsed.data;

  const hash = await getUserPasswordHash(user.id);
  if (!hash || !(await verifyPassword(currentPassword, hash)).ok) {
    return jsonError("كلمة المرور الحالية غير صحيحة", 400);
  }

  await setUserPasswordHash(user.id, await hashPassword(newPassword));
  // Anyone who knew the old password is signed out; this device stays signed in.
  await revokeOtherSessions(user.id);
  await logAction(user.id, user.name, user.role, "تغيير كلمة المرور", "user", user.id, "غيّر المستخدم كلمة مروره");
  return NextResponse.json({ ok: true });
}
