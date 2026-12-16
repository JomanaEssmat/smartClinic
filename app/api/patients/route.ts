import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { createPatient, listPatients, logAction } from "@/lib/queries";
import { jsonError, parseBody, parseQuery } from "@/lib/http";
import { patientCreateSchema, patientSearchSchema } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return jsonError("غير مسجل الدخول", 401);
  const parsed = parseQuery(req.nextUrl.searchParams, patientSearchSchema);
  if (!parsed.ok) return parsed.response;

  // Doctors only see their own patients.
  const doctorId = user.role === "doctor" ? user.doctorId ?? "__none__" : null;
  const patients = (await listPatients(parsed.data.q, { doctorId, limit: 8 })).map((p) => ({
    id: p.id,
    name: p.name,
    phone: p.phone,
    channelPref: p.channelPref,
    noShowRate: p.noShowRate,
    upcomingCount: p.upcomingCount,
    riskBand: p.riskBand,
  }));
  return NextResponse.json({ ok: true, patients });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "book")) return jsonError("غير مصرح لك بتسجيل مرضى", 403);

  const parsed = await parseBody(req, patientCreateSchema);
  if (!parsed.ok) return parsed.response;

  const patient = await createPatient(parsed.data);
  await logAction(user.id, user.name, user.role, "تسجيل مريض", "patient", patient.id, `إضافة مريض جديد: ${patient.name}`);
  return NextResponse.json({ ok: true, patient });
}
