import { NextRequest, NextResponse } from "next/server";
import { getDb, one } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { logAction } from "@/lib/queries";
import type { Role } from "@/lib/types";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body?.email || !body?.password) {
    return NextResponse.json({ ok: false, error: "البريد وكلمة المرور مطلوبان" }, { status: 400 });
  }
  const row = one<{
    id: string;
    name: string;
    email: string;
    role: Role;
    doctor_id: string | null;
    branch_id: string;
    avatar_color: string;
    password_hash: string;
  }>(getDb(), "SELECT * FROM users WHERE email = ?", String(body.email).trim().toLowerCase());

  if (!row || row.password_hash !== hashPassword(String(body.password))) {
    return NextResponse.json({ ok: false, error: "بيانات الدخول غير صحيحة" }, { status: 401 });
  }

  await setSessionCookie(row.id);
  logAction(row.id, row.name, row.role, "تسجيل دخول", "auth", row.id, "دخول ناجح إلى النظام");

  return NextResponse.json({
    ok: true,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      doctorId: row.doctor_id,
      branchId: row.branch_id,
      avatarColor: row.avatar_color,
    },
  });
}
