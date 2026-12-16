import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { getAppointment, logAction, rescheduleAppointment, updateAppointmentStatus } from "@/lib/queries";
import { STATUS_LABEL } from "@/lib/format";
import { jsonError, parseBody } from "@/lib/http";
import { rescheduleSchema, statusChangeSchema } from "@/lib/validation";

/** PATCH { status } changes the status; PATCH { date, time } reschedules. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("غير مسجل الدخول", 401);

  const { id } = await params;
  const appt = await getAppointment(id);
  if (!appt) return jsonError("الموعد غير موجود", 404);

  // Doctors may only touch their own appointments.
  if (user.role === "doctor" && appt.doctorId !== user.doctorId) {
    return jsonError("غير مصرح لك بهذا الموعد", 403);
  }

  const body = await req.clone().json().catch(() => null);

  if (body && typeof body === "object" && "status" in body) {
    const parsed = await parseBody(req, statusChangeSchema);
    if (!parsed.ok) return parsed.response;
    const { status } = parsed.data;
    const result = await updateAppointmentStatus(id, status);
    if (!result.ok) return jsonError(result.error, result.status);
    await logAction(
      user.id,
      user.name,
      user.role,
      "تغيير حالة موعد",
      "appointment",
      id,
      `تم تغيير الحالة من «${STATUS_LABEL[appt.status]}» إلى «${STATUS_LABEL[status]}» لموعد ${appt.patientName} مع ${appt.doctorName}`
    );
    // Only staff who can book are offered the waitlist suggestion.
    const waitlistMatch = can(user.role, "book") ? result.waitlistMatch : null;
    return NextResponse.json({ ok: true, appointment: result.appointment, waitlistMatch });
  }

  if (!can(user.role, "book")) return jsonError("غير مصرح لك بإعادة الجدولة", 403);
  const parsed = await parseBody(req, rescheduleSchema);
  if (!parsed.ok) return parsed.response;
  const result = await rescheduleAppointment(id, parsed.data.date, parsed.data.time);
  if (!result.ok) return jsonError(result.error, result.status);
  await logAction(
    user.id,
    user.name,
    user.role,
    "إعادة جدولة موعد",
    "appointment",
    id,
    `إعادة جدولة موعد ${appt.patientName} من ${appt.start} إلى ${result.appointment.start}`
  );
  return NextResponse.json({ ok: true, appointment: result.appointment });
}
