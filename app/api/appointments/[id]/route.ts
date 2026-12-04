import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import {
  getAppointment,
  logAction,
  rescheduleAppointment,
  updateAppointmentStatus,
} from "@/lib/queries";
import type { AppointmentStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/format";

const VALID_STATUS: AppointmentStatus[] = [
  "booked",
  "confirmed",
  "arrived",
  "in_consultation",
  "completed",
  "no_show",
  "cancelled",
];

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const appt = getAppointment(id);
  if (!appt) return NextResponse.json({ ok: false, error: "الموعد غير موجود" }, { status: 404 });

  // Doctors may only touch their own appointments.
  if (user.role === "doctor" && appt.doctorId !== user.doctorId) {
    return NextResponse.json({ ok: false, error: "غير مصرح لك بهذا الموعد" }, { status: 403 });
  }

  if (body?.status) {
    const status = String(body.status) as AppointmentStatus;
    if (!VALID_STATUS.includes(status)) {
      return NextResponse.json({ ok: false, error: "حالة غير صالحة" }, { status: 400 });
    }
    const result = updateAppointmentStatus(id, status);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    logAction(
      user.id,
      user.name,
      user.role,
      "تغيير حالة موعد",
      "appointment",
      id,
      `تم تغيير الحالة إلى «${STATUS_LABEL[status]}» لموعد ${appt.patientName} مع ${appt.doctorName}`
    );
    return NextResponse.json({ ok: true, appointment: result.appointment });
  }

  if (body?.date && body?.time) {
    if (!can(user.role, "book")) {
      return NextResponse.json({ ok: false, error: "غير مصرح لك بإعادة الجدولة" }, { status: 403 });
    }
    const result = rescheduleAppointment(id, String(body.date), String(body.time));
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 409 });
    logAction(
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

  return NextResponse.json({ ok: false, error: "لا يوجد تعديل" }, { status: 400 });
}
