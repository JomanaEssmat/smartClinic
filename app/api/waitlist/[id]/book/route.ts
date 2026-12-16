import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { bookFromWaitlist, logAction } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { waitlistBookSchema } from "@/lib/validation";

/** POST { appointmentId } — books the waiting patient into the slot freed by that cancelled appointment. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "book")) return jsonError("غير مصرح لك بالحجز", 403);

  const { id } = await params;
  const parsed = await parseBody(req, waitlistBookSchema);
  if (!parsed.ok) return parsed.response;

  const result = await bookFromWaitlist(id, parsed.data.appointmentId);
  if (!result.ok) return jsonError(result.error, result.status);
  await logAction(
    user.id,
    user.name,
    user.role,
    "حجز من قائمة الانتظار",
    "appointment",
    result.appointment.id,
    `حجز ${result.patientName} مع ${result.appointment.doctorName} يوم ${result.appointment.start} في موعد ملغي`
  );
  return NextResponse.json({ ok: true, appointment: result.appointment });
}
