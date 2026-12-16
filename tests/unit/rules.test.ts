import { describe, expect, it } from "vitest";
import { STATUS_TRANSITIONS, checkBookingSlot, checkStatusChange } from "@/lib/rules";
import type { AppointmentStatus } from "@/lib/types";

const appt = (status: AppointmentStatus, start = "2026-03-10 10:00", end = "2026-03-10 10:20") => ({ status, start, end });

describe("checkStatusChange", () => {
  it("allows every transition in the table at a plausible time", () => {
    for (const [from, targets] of Object.entries(STATUS_TRANSITIONS) as [AppointmentStatus, AppointmentStatus[]][]) {
      for (const to of targets) {
        const now = to === "booked" ? "2026-03-10 09:00" : "2026-03-10 10:30";
        expect(checkStatusChange(appt(from), to, now), `${from} -> ${to}`).toBeNull();
      }
    }
  });

  it("rejects transitions outside the table", () => {
    expect(checkStatusChange(appt("completed"), "booked", "2026-03-10 09:00")).toMatch(/لا يمكن تغيير الحالة/);
    expect(checkStatusChange(appt("cancelled"), "completed", "2026-03-10 11:00")).toMatch(/لا يمكن تغيير الحالة/);
    expect(checkStatusChange(appt("booked"), "in_consultation", "2026-03-10 10:00")).toMatch(/لا يمكن تغيير الحالة/);
  });

  it("rejects a change to the same status", () => {
    expect(checkStatusChange(appt("booked"), "booked", "2026-03-10 09:00")).toBe("الموعد بالفعل في هذه الحالة");
  });

  it("does not record a no-show before the appointment starts", () => {
    expect(checkStatusChange(appt("booked"), "no_show", "2026-03-10 09:59")).toMatch(/قبل وقت الموعد/);
    expect(checkStatusChange(appt("booked"), "no_show", "2026-03-10 10:00")).toBeNull();
  });

  it("does not record arrival for a future day", () => {
    expect(checkStatusChange(appt("booked"), "arrived", "2026-03-09 23:00")).toMatch(/يوم قادم/);
  });

  it("does not reactivate a cancelled appointment that is over", () => {
    expect(checkStatusChange(appt("cancelled"), "booked", "2026-03-10 10:20")).toMatch(/انتهى وقته/);
  });
});

describe("checkBookingSlot", () => {
  const doctor = { schedule: { "2": { start: "10:00", end: "12:00" } }, durationMin: 20 }; // Tuesdays
  const now = "2026-03-01 08:00";

  it("accepts a slot on the grid of a working day", () => {
    expect(checkBookingSlot(doctor, "2026-03-10", "10:40", now)).toBeNull();
  });

  it("rejects a day off, an off-grid time and a time outside hours", () => {
    expect(checkBookingSlot(doctor, "2026-03-11", "10:00", now)).toMatch(/لا يعمل/);
    expect(checkBookingSlot(doctor, "2026-03-10", "10:10", now)).toMatch(/خارج مواعيد/);
    expect(checkBookingSlot(doctor, "2026-03-10", "12:00", now)).toMatch(/خارج مواعيد/);
  });

  it("rejects a slot that is already over, but not one still running", () => {
    expect(checkBookingSlot(doctor, "2026-03-10", "10:00", "2026-03-10 10:20")).toMatch(/وقت مضى/);
    expect(checkBookingSlot(doctor, "2026-03-10", "10:00", "2026-03-10 10:19")).toBeNull();
  });

  it("rejects bookings more than 180 days ahead", () => {
    expect(checkBookingSlot(doctor, "2026-09-01", "10:00", now)).toMatch(/180/);
  });
});
