import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createPatient, listAppointments, listPatients, logAction } from "@/lib/queries";
import type { Channel } from "@/lib/types";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const doctorPatientIds =
    user.role === "doctor" && user.doctorId
      ? new Set(listAppointments({ doctorId: user.doctorId }).map((a) => a.patientId))
      : null;
  const patients = listPatients(q)
    .filter((p) => !doctorPatientIds || doctorPatientIds.has(p.id))
    .slice(0, 8)
    .map((p) => ({
    id: p.id,
    name: p.name,
    phone: p.phone,
    noShowRate: p.noShowRate,
    upcomingCount: p.upcomingCount,
    riskBand: p.riskBand,
  }));
  return NextResponse.json({ ok: true, patients });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body?.name || !body?.phone) {
    return NextResponse.json({ ok: false, error: "الاسم والهاتف مطلوبان" }, { status: 400 });
  }
  const patient = createPatient({
    name: String(body.name),
    phone: String(body.phone),
    nationalId: body.nationalId ? String(body.nationalId) : "",
    birthYear: body.birthYear ? Number(body.birthYear) : 1990,
    gender: body.gender === "female" ? "female" : "male",
    channelPref: (body.channelPref as Channel) || "whatsapp",
    notes: body.notes ? String(body.notes) : "",
  });
  logAction(
    user.id,
    user.name,
    user.role,
    "تسجيل مريض",
    "patient",
    patient.id,
    `إضافة مريض جديد: ${patient.name}`
  );
  return NextResponse.json({ ok: true, patient });
}
