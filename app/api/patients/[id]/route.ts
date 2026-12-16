import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { getPatient, logAction, updatePatient, updatePatientConsent } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { consentSchema, patientUpdateSchema } from "@/lib/validation";

/**
 * PATCH { field: "consent_contact" | "consent_analysis", value: boolean } changes a consent;
 * PATCH { name, phone, ... } edits the patient's profile.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("غير مسجل الدخول", 401);
  if (!can(user.role, "book")) return jsonError("غير مصرح", 403);

  const { id } = await params;
  const body = await req.clone().json().catch(() => null);

  if (body && typeof body === "object" && "field" in body) {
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

  const parsed = await parseBody(req, patientUpdateSchema);
  if (!parsed.ok) return parsed.response;

  const before = await getPatient(id);
  if (!before) return jsonError("المريض غير موجود", 404);
  const patient = await updatePatient(id, parsed.data);
  if (!patient) return jsonError("المريض غير موجود", 404);

  const changed = (
    [
      ["name", "الاسم"],
      ["phone", "الهاتف"],
      ["nationalId", "الرقم القومي"],
      ["birthYear", "سنة الميلاد"],
      ["gender", "النوع"],
      ["channelPref", "قناة التواصل"],
      ["notes", "الملاحظات"],
    ] as const
  )
    .filter(([key]) => before[key] !== patient[key])
    .map(([, label]) => label);

  await logAction(
    user.id,
    user.name,
    user.role,
    "تعديل بيانات مريض",
    "patient",
    id,
    changed.length ? `تعديل ${changed.join("، ")} للمريض ${patient.name}` : `حفظ بيانات ${patient.name} بدون تغيير`
  );
  return NextResponse.json({ ok: true, patient });
}
