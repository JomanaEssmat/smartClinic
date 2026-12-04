import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { getDb, run } from "@/lib/db";
import { logAction } from "@/lib/queries";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => null);

  if (body?.field === "consent_contact" || body?.field === "consent_analysis") {
    if (!can(user.role, "settings") && user.role !== "reception") {
      return NextResponse.json({ ok: false, error: "غير مصرح" }, { status: 403 });
    }
    run(getDb(), `UPDATE patients SET ${body.field} = ? WHERE id = ?`, body.value ? 1 : 0, id);
    logAction(
      user.id,
      user.name,
      user.role,
      "تحديث موافقة",
      "patient",
      id,
      `${body.field === "consent_contact" ? "موافقة التواصل" : "موافقة التحليل"}: ${body.value ? "مفعّلة" : "ملغاة"}`
    );
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: "تعديل غير مدعوم" }, { status: 400 });
}
