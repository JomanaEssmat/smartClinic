import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can, isProtectedDemoUser, revokeUserSessions, ROLE_LABEL } from "@/lib/auth";
import { getManagedUser, logAction, setUserActive, setUserPasswordHash, updateUserRole } from "@/lib/queries";
import { hashPassword } from "@/lib/password";
import { jsonError, parseBody } from "@/lib/http";
import { userUpdateSchema } from "@/lib/validation";

/** PATCH { action: "set_role" | "set_active" | "reset_password", ... } — admin only. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "users")) return jsonError("إدارة المستخدمين متاحة لمدير النظام فقط", 403);

  const { id } = await params;
  if (id === user.id) {
    return jsonError("لا يمكنك تعديل حسابك من هنا. لتغيير كلمة المرور استخدم «تغيير كلمة المرور»", 400);
  }
  if (isProtectedDemoUser(id)) return jsonError("الحسابات الأساسية للعيادة محمية ولا يمكن تعديلها", 403);

  const target = await getManagedUser(id);
  if (!target) return jsonError("المستخدم غير موجود", 404);

  const parsed = await parseBody(req, userUpdateSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  if (body.action === "set_role") {
    const result = await updateUserRole(id, body.role);
    if (!result.ok) return jsonError(result.error, result.status);
    await logAction(user.id, user.name, user.role, "تغيير دور مستخدم", "user", id, `${target.name}: ${ROLE_LABEL[target.role]} ← ${ROLE_LABEL[body.role]}`);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "set_active") {
    const result = await setUserActive(id, body.active);
    if (!result.ok) return jsonError(result.error, result.status);
    // A deactivated account is signed out everywhere immediately.
    if (!body.active) await revokeUserSessions(id);
    await logAction(
      user.id,
      user.name,
      user.role,
      body.active ? "تفعيل مستخدم" : "إيقاف مستخدم",
      "user",
      id,
      `${target.name} (${target.email})`
    );
    return NextResponse.json({ ok: true });
  }

  await setUserPasswordHash(id, await hashPassword(body.password));
  await revokeUserSessions(id);
  await logAction(user.id, user.name, user.role, "إعادة تعيين كلمة مرور", "user", id, `${target.name} — تم تسجيل خروجه من كل الأجهزة`);
  return NextResponse.json({ ok: true });
}
