import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { createDoctor, logAction } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { doctorSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings")) return jsonError("إدارة الأطباء متاحة للإدارة فقط", 403);

  const parsed = await parseBody(req, doctorSchema);
  if (!parsed.ok) return parsed.response;

  const result = await createDoctor(parsed.data);
  if (!result.ok) return jsonError(result.error, result.status);
  await logAction(user.id, user.name, user.role, "إضافة طبيب", "doctor", result.doctor.id, `${result.doctor.name} — ${result.doctor.specialty}`);
  return NextResponse.json({ ok: true, doctor: result.doctor });
}
