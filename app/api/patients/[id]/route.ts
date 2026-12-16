import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { logAction, updatePatientConsent } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { consentSchema } from "@/lib/validation";

/** PATCH { field: "consent_contact" | "consent_analysis", value: boolean } */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("غير مسجل الدخول", 401);
  if (!can(user.role, "settings") && user.role !== "reception") return jsonError("غير مصرح", 403);

  const { id } = await params;
  const parsed = await parseBody(req, consentSchema);
  if (!parsed.ok) return parsed.response;
  const { field, value } = parsed.data;

  const found = await updatePatientConsent(id, field, value);
  if (!found) return jsonError("المريض غير موجود", 404);

  await logAction(
    user.id,
    user.name,
    user.role,
    "تحديث موافقة",
    "patient",
    id,
    `${field === "consent_contact" ? "موافقة التواصل" : "موافقة التحليل"}: ${value ? "مفعّلة" : "ملغاة"}`
  );
  return NextResponse.json({ ok: true });
}
