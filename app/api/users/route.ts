import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can, ROLE_LABEL } from "@/lib/auth";
import { createUser, listUsers, logAction } from "@/lib/queries";
import { hashPassword } from "@/lib/password";
import { jsonError, parseBody } from "@/lib/http";
import { userCreateSchema } from "@/lib/validation";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "users")) return jsonError("غير مصرح", 403);
  return NextResponse.json({ ok: true, users: await listUsers() });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "users")) return jsonError("إدارة المستخدمين متاحة لمدير النظام فقط", 403);

  const parsed = await parseBody(req, userCreateSchema);
  if (!parsed.ok) return parsed.response;
  const { password, ...input } = parsed.data;

  const result = await createUser({ ...input, passwordHash: await hashPassword(password) });
  if (!result.ok) return jsonError(result.error, result.status);

  await logAction(
    user.id,
    user.name,
    user.role,
    "إضافة مستخدم",
    "user",
    result.user.id,
    `${result.user.name} (${result.user.email}) — ${ROLE_LABEL[result.user.role]}`
  );
  return NextResponse.json({ ok: true, user: result.user });
}
