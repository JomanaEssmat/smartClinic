import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import {
  createAppointment,
  doctorNoShowRate,
  findConflict,
  findPatientConflict,
  getDoctor,
  getPatient,
  listAppointments,
  logAction,
} from "@/lib/queries";
import { getDb, getSetting } from "@/lib/db";
import { scoreNoShow, DEFAULT_THRESHOLDS } from "@/lib/ml";
import { addMinutes, diffDays, slotsForDay, todayStr, weekdayOf } from "@/lib/time";
import type { Channel, VisitType } from "@/lib/types";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  const sp = req.nextUrl.searchParams;

  if (sp.get("preview") === "1") {
    const patientId = sp.get("patientId") ?? "";
    const doctorId = sp.get("doctorId") ?? "";
    const date = sp.get("date") ?? "";
    const time = sp.get("time") ?? "";
    const doctor = getDoctor(doctorId);
    const patient = getPatient(patientId);
    if (!doctor || !patient) {
      return NextResponse.json({ ok: false, error: "بيانات غير صالحة" }, { status: 400 });
    }
    const start = `${date} ${time}`;
    const end = addMinutes(start, doctor.durationMin);
    if (findConflict(doctorId, start, end)) {
      return NextResponse.json({ ok: false, error: "هذا الوقت محجوز مسبقًا" }, { status: 409 });
    }
    if (findPatientConflict(patientId, start, end)) {
      return NextResponse.json({ ok: false, error: "للمريض موعد آخر في نفس الوقت" }, { status: 409 });
    }
    const result = scoreNoShow(
      {
        leadDays: diffDays(todayStr(), date),
        dayOfWeek: weekdayOf(date),
        hour: Number(time.split(":")[0]),
        visitType: (sp.get("visitType") as VisitType) || "followup",
        channel: (sp.get("channel") as Channel) || "whatsapp",
        reschedules: 0,
        priorNoShowRate: patient.noShowRate,
        totalVisits: patient.totalVisits,
        daysSinceLastVisit: patient.lastVisit ? diffDays(patient.lastVisit.split(" ")[0], date) : null,
        doctorNoShowRate: doctorNoShowRate(doctorId),
        confirmed: false,
        remindersSent: 0,
      },
      getSetting(getDb(), "thresholds", DEFAULT_THRESHOLDS)
    );
    return NextResponse.json({ ok: true, result });
  }

  const doctorId = sp.get("doctorId") ?? "";
  const patientId = sp.get("patientId") ?? "";
  const date = sp.get("date") ?? todayStr();
  const doctor = getDoctor(doctorId);
  if (!doctor) return NextResponse.json({ ok: false, error: "طبيب غير موجود" }, { status: 404 });

  const slots = slotsForDay(doctor.schedule, weekdayOf(date), doctor.durationMin);
  const booked = listAppointments({
    date,
    doctorId,
    statuses: ["booked", "confirmed", "arrived", "in_consultation"],
  });
  const patientBooked = patientId
    ? listAppointments({
        date,
        patientId,
        statuses: ["booked", "confirmed", "arrived", "in_consultation"],
      })
    : [];

  const payload = slots.map((time) => {
    const start = `${date} ${time}`;
    const end = addMinutes(start, doctor.durationMin);
    const doctorTaken = booked.some((b) => b.start < end && b.end > start);
    const patientTaken = patientBooked.some((b) => b.start < end && b.end > start);
    return { time, available: !doctorTaken && !patientTaken };
  });

  return NextResponse.json({ ok: true, slots: payload, duration: doctor.durationMin });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "book")) {
    return NextResponse.json({ ok: false, error: "غير مصرح لك بالحجز" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const { patientId, doctorId, date, time, visitType, channel, notes } = body ?? {};

  if (!patientId || !doctorId || !date || !time) {
    return NextResponse.json({ ok: false, error: "بيانات الحجز ناقصة" }, { status: 400 });
  }

  const result = createAppointment({
    patientId: String(patientId),
    doctorId: String(doctorId),
    date: String(date),
    time: String(time),
    visitType: (visitType as VisitType) || "followup",
    channel: (channel as Channel) || "whatsapp",
    notes: notes ? String(notes) : "",
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 409 });
  }

  logAction(
    user.id,
    user.name,
    user.role,
    "حجز موعد",
    "appointment",
    result.appointment.id,
    `حجز موعد للمريض ${result.appointment.patientName} مع ${result.appointment.doctorName} في ${result.appointment.start}`
  );

  return NextResponse.json({ ok: true, appointment: result.appointment });
}
