import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { getUserForLogin, logAction } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { loginSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const parsed = await parseBody(req, loginSchema);
  if (!parsed.ok) return parsed.response;
  const { email, password } = parsed.data;

  const row = await getUserForLogin(email);
  if (!row || row.passwordHash !== hashPassword(password)) {
    return jsonError("بيانات الدخول غير صحيحة", 401);
  }

  await setSessionCookie(row.id);
  await logAction(row.id, row.name, row.role, "تسجيل دخول", "auth", row.id, "دخول ناجح إلى النظام");

  const { passwordHash: _hash, ...user } = row;
  return NextResponse.json({ ok: true, user });
}
