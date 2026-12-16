import { describe, expect, it } from "vitest";
import {
  bookingSchema,
  changePasswordSchema,
  doctorSchema,
  normalizeEgyptianMobile,
  patientCreateSchema,
  userCreateSchema,
} from "@/lib/validation";

describe("phone numbers", () => {
  it("normalises Arabic digits, spaces and country codes", () => {
    expect(normalizeEgyptianMobile("٠١٠ ١٢٣٤ ٥٦٧٨")).toBe("01012345678");
    expect(normalizeEgyptianMobile("+20 100-123-4567")).toBe("01001234567");
    expect(normalizeEgyptianMobile("00201001234567")).toBe("01001234567");
  });
});

describe("patientCreateSchema", () => {
  const base = { name: "أحمد محمود", phone: "01012345678" };

  it("defaults consent to false (opt-in)", () => {
    const p = patientCreateSchema.parse(base);
    expect(p.consentContact).toBe(false);
    expect(p.consentAnalysis).toBe(false);
    expect(p.birthYear).toBeNull();
  });

  it("rejects invalid phones and national IDs", () => {
    expect(patientCreateSchema.safeParse({ ...base, phone: "0123" }).success).toBe(false);
    expect(patientCreateSchema.safeParse({ ...base, nationalId: "123" }).success).toBe(false);
    expect(patientCreateSchema.safeParse({ ...base, nationalId: "29001011234567" }).success).toBe(true);
  });
});

describe("bookingSchema", () => {
  it("rejects impossible dates and times", () => {
    const ok = { patientId: "p1", doctorId: "d1", date: "2026-03-10", time: "10:00", visitType: "first", channel: "whatsapp" };
    expect(bookingSchema.safeParse(ok).success).toBe(true);
    expect(bookingSchema.safeParse({ ...ok, date: "2026-02-30" }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...ok, time: "25:00" }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...ok, channel: "fax" }).success).toBe(false);
  });
});

describe("users", () => {
  const user = { name: "سارة فؤاد", email: " Sara@Clinic.COM ", role: "reception", branchId: "b1", password: "longenough" };

  it("lower-cases and trims emails", () => {
    expect(userCreateSchema.parse(user).email).toBe("sara@clinic.com");
  });

  it("requires a doctor profile for doctor accounts", () => {
    expect(userCreateSchema.safeParse({ ...user, role: "doctor" }).success).toBe(false);
    expect(userCreateSchema.safeParse({ ...user, role: "doctor", doctorId: "d1" }).success).toBe(true);
  });

  it("enforces password length and a different new password", () => {
    expect(userCreateSchema.safeParse({ ...user, password: "short" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: "samepass1", newPassword: "samepass1" }).success).toBe(false);
  });
});

describe("doctorSchema", () => {
  const doctor = {
    name: "د. كريم نبيل",
    specialty: "جلدية",
    room: "9",
    branchId: "b1",
    durationMin: 15,
    color: "#0369A1",
    maxPerDay: 30,
    schedule: { "0": { start: "10:00", end: "14:00" } },
  };

  it("accepts a partial week", () => {
    expect(doctorSchema.safeParse(doctor).success).toBe(true);
  });

  it("rejects an empty week, reversed hours and unknown days", () => {
    expect(doctorSchema.safeParse({ ...doctor, schedule: {} }).success).toBe(false);
    expect(doctorSchema.safeParse({ ...doctor, schedule: { "0": { start: "14:00", end: "10:00" } } }).success).toBe(false);
    expect(doctorSchema.safeParse({ ...doctor, schedule: { "7": { start: "10:00", end: "14:00" } } }).success).toBe(false);
  });
});
