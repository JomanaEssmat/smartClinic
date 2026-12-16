import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { logAction, updateDoctor } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { doctorSchema } from "@/lib/validation";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings")) return jsonError("إدارة الأطباء متاحة للإدارة فقط", 403);

  const { id } = await params;
  const parsed = await parseBody(req, doctorSchema);
  if (!parsed.ok) return parsed.response;

  const result = await updateDoctor(id, parsed.data);
  if (!result.ok) return jsonError(result.error, result.status);
  await logAction(user.id, user.name, user.role, "تعديل بيانات طبيب", "doctor", id, `${result.doctor.name}: تحديث البيانات ومواعيد العمل (تطبق على الحجوزات الجديدة)`);
  return NextResponse.json({ ok: true, doctor: result.doctor });
}
