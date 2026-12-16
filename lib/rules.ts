/**
 * Booking and status rules. Pure functions with no database access, so they can
 * be shared by the API, the UI (to show only valid options) and unit tests.
 */
import { STATUS_LABEL } from "./format";
import { addMinutes, diffDays, slotsForDay, weekdayOf } from "./time";
import type { AppointmentStatus, WeeklySchedule } from "./types";

/** Statuses that occupy a slot. Must match the WHERE clause of the exclusion constraints. */
export const ACTIVE_STATUSES: AppointmentStatus[] = ["booked", "confirmed", "arrived", "in_consultation"];

/** How far ahead a slot can be booked. */
export const MAX_BOOKING_DAYS_AHEAD = 180;

/**
 * Allowed status changes. Anything not listed is rejected.
 * - no_show -> arrived: the patient came late after being marked absent.
 * - cancelled -> booked: undo an accidental cancellation (if the slot is still free).
 * - completed is final.
 */
export const STATUS_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  booked: ["confirmed", "arrived", "no_show", "cancelled"],
  confirmed: ["arrived", "no_show", "cancelled"],
  arrived: ["in_consultation", "completed", "cancelled"],
  in_consultation: ["completed"],
  completed: [],
  no_show: ["arrived"],
  cancelled: ["booked"],
};

/** Statuses that can be moved to another date or time. */
export const RESCHEDULABLE_STATUSES: AppointmentStatus[] = ["booked", "confirmed"];

/**
 * Checks a status change. `now` is the clinic's current time, "YYYY-MM-DD HH:MM".
 * Returns an error message in Arabic, or null when the change is allowed.
 */
export function checkStatusChange(
  appt: { status: AppointmentStatus; start: string; end: string },
  next: AppointmentStatus,
  now: string
): string | null {
  if (appt.status === next) return "الموعد بالفعل في هذه الحالة";
  if (!STATUS_TRANSITIONS[appt.status].includes(next)) {
    return `لا يمكن تغيير الحالة من «${STATUS_LABEL[appt.status]}» إلى «${STATUS_LABEL[next]}»`;
  }
  const apptDay = appt.start.slice(0, 10);
  const today = now.slice(0, 10);
  if (next === "no_show" && now < appt.start) {
    return "لا يمكن تسجيل غياب قبل وقت الموعد";
  }
  if ((next === "arrived" || next === "in_consultation" || next === "completed") && apptDay > today) {
    return "لا يمكن تسجيل حضور لموعد في يوم قادم";
  }
  if (next === "booked" && appt.end <= now) {
    return "لا يمكن إعادة تفعيل موعد انتهى وقته";
  }
  return null;
}

/**
 * Checks that a slot can be booked for a doctor: on a working day, inside working
 * hours, aligned to the doctor's slot grid, not already over, and not too far ahead.
 */
export function checkBookingSlot(
  doctor: { schedule: WeeklySchedule; durationMin: number },
  date: string,
  time: string,
  now: string
): string | null {
  const slots = slotsForDay(doctor.schedule, weekdayOf(date), doctor.durationMin);
  if (!slots.length) return "الطبيب لا يعمل في هذا اليوم";
  if (!slots.includes(time)) return "هذا الوقت خارج مواعيد عمل الطبيب";
  const end = addMinutes(`${date} ${time}`, doctor.durationMin);
  if (end <= now) return "لا يمكن الحجز في وقت مضى";
  if (diffDays(now.slice(0, 10), date) > MAX_BOOKING_DAYS_AHEAD) {
    return `لا يمكن الحجز بعد أكثر من ${MAX_BOOKING_DAYS_AHEAD} يومًا`;
  }
  return null;
}
