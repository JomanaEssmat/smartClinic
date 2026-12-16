import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { appointmentLinks, auditLogs, waitlist } from "@/lib/db/schema";
import {
  applyPatientLinkAction,
  bookFromWaitlist,
  createAppointment,
  createUser,
  getAppointment,
  getPatientLinkView,
  recordRiskAction,
  updateAppointmentStatus,
  updatePatientConsent,
} from "@/lib/queries";
import { freeSlot, useTestDatabase } from "./helpers";

useTestDatabase();

const book = async (patientId: string, doctorId: string, fromDays = 2) => {
  const { date, time } = await freeSlot(doctorId, patientId, fromDays);
  const r = await createAppointment({ patientId, doctorId, date, time, visitType: "followup", channel: "whatsapp", notes: "" });
  if (!r.ok) throw new Error(r.error);
  return r.appointment;
};

const tokenOf = (url: string) => decodeURIComponent(url).match(/\/c\/([A-Za-z0-9_-]+)/)![1];

describe("patient reminder links", () => {
  it("builds a WhatsApp message with a private link the patient can confirm from", async () => {
    await updatePatientConsent("p20", "consent_contact", true);
    const appt = await book("p20", "d1");

    const sent = await recordRiskAction(appt.id, "remind", { baseUrl: "https://clinic.test" });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.messageUrl).toMatch(/^(https:\/\/wa\.me\/20|sms:\+20)/);
    expect(sent.message).toContain("https://clinic.test/c/");
    expect((await getAppointment(appt.id))!.remindersSent).toBe(1);

    const token = tokenOf(sent.messageUrl!);
    // Only the hash of the token is stored.
    const db = await getDb();
    const stored = await db.select().from(appointmentLinks).where(eq(appointmentLinks.appointmentId, appt.id));
    expect(stored).toHaveLength(1);
    expect(stored[0].id).not.toContain(token);

    const view = await getPatientLinkView(token);
    expect(view).toMatchObject({ status: "booked", canConfirm: true, canCancel: true });

    const confirmed = await applyPatientLinkAction(token, "confirm");
    expect(confirmed.ok && confirmed.view.status).toBe("confirmed");
    expect(await applyPatientLinkAction(token, "confirm")).toMatchObject({ ok: false, status: 409 });

    const log = await db.select().from(auditLogs).where(eq(auditLogs.entityId, appt.id));
    expect(log.some((l) => l.actorRole === "patient")).toBe(true);
  });

  it("lets the patient cancel, and rejects unknown or expired links", async () => {
    await updatePatientConsent("p21", "consent_contact", true);
    const appt = await book("p21", "d2");
    const sent = await recordRiskAction(appt.id, "remind", { baseUrl: "https://clinic.test" });
    if (!sent.ok) throw new Error(sent.error);
    const token = tokenOf(sent.messageUrl!);

    expect((await applyPatientLinkAction(token, "cancel")).ok).toBe(true);
    expect((await getAppointment(appt.id))!.status).toBe("cancelled");

    expect(await getPatientLinkView("not-a-real-token-at-all-123")).toBeNull();
    expect(await getPatientLinkView("../../etc")).toBeNull();

    const db = await getDb();
    await db
      .update(appointmentLinks)
      .set({ expiresAt: sql`now() - interval '1 minute'` })
      .where(eq(appointmentLinks.appointmentId, appt.id));
    expect(await getPatientLinkView(token)).toBeNull();
  });

  it("refuses reminders without contact consent", async () => {
    await updatePatientConsent("p22", "consent_contact", false);
    const appt = await book("p22", "d3");
    expect(await recordRiskAction(appt.id, "remind", { baseUrl: "https://clinic.test" })).toMatchObject({ ok: false, status: 409 });
  });
});

describe("waitlist", () => {
  it("offers a cancelled slot to the waiting patient and books them into it", async () => {
    const db = await getDb();
    await db.update(waitlist).set({ status: "expired" }).where(eq(waitlist.doctorId, "d4"));

    const waiting = await book("p23", "d4", 20);
    expect((await recordRiskAction(waiting.id, "waitlist", { baseUrl: "" })).ok).toBe(true);
    expect(await recordRiskAction(waiting.id, "waitlist", { baseUrl: "" })).toMatchObject({ ok: false, status: 409 });

    const freed = await book("p24", "d4", 2);
    const cancelled = await updateAppointmentStatus(freed.id, "cancelled");
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;
    expect(cancelled.waitlistMatch).toMatchObject({ patientId: "p23" });

    const booked = await bookFromWaitlist(cancelled.waitlistMatch!.id, freed.id);
    expect(booked.ok && booked.appointment.start).toBe(freed.start);
    expect(booked.ok && booked.appointment.patientId).toBe("p23");
    expect(await bookFromWaitlist(cancelled.waitlistMatch!.id, freed.id)).toMatchObject({ ok: false, status: 409 });
  });
});

describe("users", () => {
  it("rejects a duplicate email and keeps emails lower-case", async () => {
    const input = { name: "مستخدم", email: "new@clinic.test", role: "reception" as const, doctorId: null, branchId: "b1", passwordHash: "x" };
    expect((await createUser(input)).ok).toBe(true);
    expect(await createUser(input)).toMatchObject({ ok: false, status: 409 });
    const db = await getDb();
    await expect(
      db.execute(sql`INSERT INTO users (name, email, password_hash, role, branch_id) VALUES ('x', 'UPPER@clinic.test', 'x', 'reception', 'b1')`)
    ).rejects.toThrow();
  });
});
