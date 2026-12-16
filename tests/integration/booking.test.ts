import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { appointments } from "@/lib/db/schema";
import {
  createAppointment,
  createPatient,
  getAppointment,
  getDoctor,
  getPatient,
  listSlots,
  rescheduleAppointment,
  updateAppointmentStatus,
} from "@/lib/queries";
import { addDays, addMinutes, todayStr } from "@/lib/time";
import { freeSlot, useTestDatabase } from "./helpers";

useTestDatabase();

const book = (patientId: string, doctorId: string, date: string, time: string) =>
  createAppointment({ patientId, doctorId, date, time, visitType: "followup", channel: "whatsapp", notes: "" });

/** Finds the PostgreSQL error code behind a Drizzle error. */
function pgCode(e: unknown): string | undefined {
  let cur = e as { code?: string; cause?: unknown } | undefined;
  for (let i = 0; i < 4 && cur; i++) {
    if (typeof cur.code === "string") return cur.code;
    cur = cur.cause as typeof cur;
  }
}

describe("booking", () => {
  it("books a free slot and scores it with the current model", async () => {
    const { date, time } = await freeSlot("d1", "p1");
    const r = await book("p1", "d1", date, time);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.appointment.start).toBe(`${date} ${time}`);
    expect(r.appointment.status).toBe("booked");
    expect(r.appointment.modelVersion).toMatch(/^no-show-v2/);
    expect(r.appointment.riskScore).toBeGreaterThan(0);
  });

  it("refuses the same slot for the same doctor or the same patient", async () => {
    const { date, time } = await freeSlot("d2", "p2");
    expect((await book("p2", "d2", date, time)).ok).toBe(true);

    const sameDoctor = await book("p3", "d2", date, time);
    expect(sameDoctor).toMatchObject({ ok: false, status: 409 });

    // Same time with another doctor who is free then: the patient cannot be in two places.
    let other: string | null = null;
    for (const id of ["d1", "d3", "d4", "d5", "d6"]) {
      const slots = await listSlots((await getDoctor(id))!, date);
      if (slots.some((s) => s.time === time && s.available)) other = id;
    }
    if (other) {
      expect(await book("p2", other, date, time)).toMatchObject({ ok: false, status: 409, error: "للمريض موعد آخر في نفس الوقت" });
    }
  });

  it("allows exactly one of many simultaneous bookings for one slot", async () => {
    const { date, time } = await freeSlot("d4", "p5");
    const patients = ["p5", "p6", "p7", "p8", "p9", "p10"];
    const results = await Promise.all(patients.map((p) => book(p, "d4", date, time)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.status === 409)).toBe(true);
  });

  it("is protected by the database itself, not only by the API", async () => {
    const db = await getDb();
    const doctor = (await getDoctor("d5"))!;
    // Two consecutive free slots: book the first, then test the database directly.
    let pair: { date: string; first: string; second: string } | null = null;
    for (let i = 2; i < 40 && !pair; i++) {
      const date = addDays(todayStr(), i);
      const slots = await listSlots(doctor, date);
      for (let j = 0; j + 1 < slots.length && !pair; j++) {
        if (slots[j].available && slots[j + 1].available) pair = { date, first: slots[j].time, second: slots[j + 1].time };
      }
    }
    if (!pair) throw new Error("no two consecutive free slots");
    const r = await book("p11", "d5", pair.date, pair.first);
    if (!r.ok) throw new Error(r.error);

    const insert = (startAt: string, endAt: string) =>
      db.insert(appointments).values({
        patientId: "p12",
        doctorId: "d5",
        branchId: r.appointment.branchId,
        startAt,
        endAt,
        modelVersion: "test",
      });

    // Overlapping the booked slot, bypassing every API check.
    await expect(insert(r.appointment.start, r.appointment.end)).rejects.toSatisfy((e) => pgCode(e) === "23P01");
    await expect(insert(addMinutes(r.appointment.start, 10), addMinutes(r.appointment.end, 10))).rejects.toSatisfy(
      (e) => pgCode(e) === "23P01"
    );
    // Back-to-back (touching only at the edge) is allowed.
    await insert(r.appointment.end, addMinutes(r.appointment.end, doctor.durationMin));
  });

  it("rejects bad references and values at the database level", async () => {
    const db = await getDb();
    const bad = (values: Record<string, unknown>) =>
      db.insert(appointments).values({
        patientId: "p1",
        doctorId: "d1",
        branchId: "b1",
        startAt: "2030-01-01 10:00",
        endAt: "2030-01-01 10:20",
        modelVersion: "test",
        ...values,
      } as typeof appointments.$inferInsert);
    await expect(bad({ patientId: "nobody" })).rejects.toSatisfy((e) => pgCode(e) === "23503");
    await expect(bad({ endAt: "2030-01-01 09:00" })).rejects.toSatisfy((e) => pgCode(e) === "23514");
    await expect(bad({ riskScore: 150 })).rejects.toSatisfy((e) => pgCode(e) === "23514");
  });

  it("follows the status workflow and frees the slot on cancellation", async () => {
    const { date, time } = await freeSlot("d6", "p13");
    const r = await book("p13", "d6", date, time);
    if (!r.ok) throw new Error(r.error);
    const id = r.appointment.id;

    expect(await updateAppointmentStatus(id, "completed")).toMatchObject({ ok: false, status: 400 });
    const confirmed = await updateAppointmentStatus(id, "confirmed");
    expect(confirmed.ok && confirmed.appointment.riskScore).toBeLessThan(r.appointment.riskScore);

    expect((await updateAppointmentStatus(id, "cancelled")).ok).toBe(true);
    expect((await book("p14", "d6", date, time)).ok).toBe(true);

    // Undoing the cancellation now collides with the new booking.
    expect(await updateAppointmentStatus(id, "booked")).toMatchObject({ ok: false, status: 409 });
  });

  it("reschedules, counting the change and resetting confirmation", async () => {
    const first = await freeSlot("d1", "p15", 3);
    const r = await book("p15", "d1", first.date, first.time);
    if (!r.ok) throw new Error(r.error);
    await updateAppointmentStatus(r.appointment.id, "confirmed");

    const next = await freeSlot("d1", "p15", 10);
    const moved = await rescheduleAppointment(r.appointment.id, next.date, next.time);
    expect(moved.ok).toBe(true);
    const after = (await getAppointment(r.appointment.id))!;
    expect(after.start).toBe(`${next.date} ${next.time}`);
    expect(after.reschedules).toBe(1);
    expect(after.confirmed).toBe(false);
    expect(after.status).toBe("booked");
  });

  it("computes patient statistics from appointments, never stored", async () => {
    const p = await createPatient({
      name: "مريض اختبار",
      phone: "01099999999",
      nationalId: "",
      birthYear: null,
      gender: null,
      channelPref: "whatsapp",
      consentContact: true,
      consentAnalysis: true,
      notes: "",
    });
    expect(p).toMatchObject({ totalVisits: 0, noShowRate: 0, upcomingCount: 0 });
    const { date, time } = await freeSlot("d2", p.id);
    await book(p.id, "d2", date, time);
    expect((await getPatient(p.id))!.upcomingCount).toBe(1);
  });
});
