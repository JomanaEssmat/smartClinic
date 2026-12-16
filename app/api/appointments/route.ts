import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import {
  createAppointment,
  findConflict,
  findPatientConflict,
  getDoctor,
  getPatient,
  listSlots,
  logAction,
  scoreAppointment,
} from "@/lib/queries";
import { checkBookingSlot } from "@/lib/rules";
import { addMinutes, nowStamp } from "@/lib/time";
import { jsonError, parseBody, parseQuery } from "@/lib/http";
import { bookingSchema, previewQuerySchema, slotsQuerySchema } from "@/lib/validation";

/**
 * GET ?doctorId&date[&patientId]          -> the doctor's slots that day, with availability
 * GET ?preview=1&patientId&doctorId&date&time[&visitType&channel] -> risk score before booking
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return jsonError("غير مسجل الدخول", 401);
  const sp = req.nextUrl.searchParams;

  if (sp.get("preview") === "1") {
    if (!can(user.role, "book")) return jsonError("غير مصرح", 403);
    sp.delete("preview");
    const parsed = parseQuery(sp, previewQuerySchema);
    if (!parsed.ok) return parsed.response;
    const q = parsed.data;
    const [doctor, patient] = await Promise.all([getDoctor(q.doctorId), getPatient(q.patientId)]);
    if (!doctor || !patient) return jsonError("بيانات غير صالحة", 400);

    const slotError = checkBookingSlot(doctor, q.date, q.time, nowStamp());
    if (slotError) return jsonError(slotError, 400);
    const start = `${q.date} ${q.time}`;
    const end = addMinutes(start, doctor.durationMin);
    if (await findConflict(doctor.id, start, end)) return jsonError("هذا الوقت محجوز مسبقًا", 409);
    if (await findPatientConflict(patient.id, start, end)) return jsonError("للمريض موعد آخر في نفس الوقت", 409);

    const result = await scoreAppointment({
      patient,
      doctorId: doctor.id,
      date: q.date,
      time: q.time,
      visitType: q.visitType,
      channel: q.channel,
      reschedules: 0,
      confirmed: false,
      remindersSent: 0,
    });
    return NextResponse.json({ ok: true, result });
  }

  const parsed = parseQuery(sp, slotsQuerySchema);
  if (!parsed.ok) return parsed.response;
  const doctor = await getDoctor(parsed.data.doctorId);
  if (!doctor) return jsonError("طبيب غير موجود", 404);
  const slots = await listSlots(doctor, parsed.data.date, parsed.data.patientId);
  return NextResponse.json({ ok: true, slots, duration: doctor.durationMin });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "book")) return jsonError("غير مصرح لك بالحجز", 403);

  const parsed = await parseBody(req, bookingSchema);
  if (!parsed.ok) return parsed.response;

  const result = await createAppointment(parsed.data);
  if (!result.ok) return jsonError(result.error, result.status);

  const appt = result.appointment;
  await logAction(
    user.id,
    user.name,
    user.role,
    "حجز موعد",
    "appointment",
    appt.id,
    `حجز موعد للمريض ${appt.patientName} مع ${appt.doctorName} في ${appt.start}`
  );
  return NextResponse.json({ ok: true, appointment: appt });
}
