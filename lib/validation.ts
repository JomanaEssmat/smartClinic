/**
 * Input validation for every API route. Each request body or query string is
 * parsed by one of these schemas before it reaches the data layer, so the
 * database only ever receives well-formed values.
 */
import { z } from "zod";
import { isValidDate } from "./time";

// Arabic default messages for anything without a custom one.
z.config(z.locales.ar());

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;

/** Converts Arabic-Indic digits to Latin and strips spaces, dashes and brackets. */
export function normalizeDigits(value: string): string {
  return value
    .replace(ARABIC_DIGITS, (ch) => String((ch.charCodeAt(0) & 0xf) % 10))
    .replace(/[\s\-()]/g, "");
}

/** Egyptian mobile number, accepting +20 / 0020 prefixes: returns 01XXXXXXXXX. */
export function normalizeEgyptianMobile(value: string): string {
  const digits = normalizeDigits(value);
  if (digits.startsWith("+20")) return `0${digits.slice(3)}`;
  if (digits.startsWith("0020")) return `0${digits.slice(4)}`;
  return digits;
}

const id = z.string().trim().min(1, "معرّف مطلوب").max(64);
const dateStr = z.string().refine(isValidDate, "تاريخ غير صالح");
const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "وقت غير صالح");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `النص أطول من ${max} حرفًا`)
    .nullish()
    .transform((v) => v ?? "");

export const roleSchema = z.enum(["admin", "manager", "reception", "doctor"]);
export const statusSchema = z.enum([
  "booked",
  "confirmed",
  "arrived",
  "in_consultation",
  "completed",
  "no_show",
  "cancelled",
]);
export const channelSchema = z.enum(["whatsapp", "sms", "call", "online", "walkin"]);
export const visitTypeSchema = z.enum(["first", "followup"]);

// ---------------- Auth ----------------

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("بريد إلكتروني غير صالح").max(200)),
  password: z.string().min(1, "كلمة المرور مطلوبة").max(200),
});

// ---------------- Appointments ----------------

export const bookingSchema = z.object({
  patientId: id,
  doctorId: id,
  date: dateStr,
  time: timeStr,
  visitType: visitTypeSchema.default("followup"),
  channel: channelSchema.default("whatsapp"),
  notes: optionalText(500),
});

export const slotsQuerySchema = z.object({
  doctorId: id,
  date: dateStr,
  patientId: id.optional(),
});

export const previewQuerySchema = z.object({
  patientId: id,
  doctorId: id,
  date: dateStr,
  time: timeStr,
  visitType: visitTypeSchema.default("followup"),
  channel: channelSchema.default("whatsapp"),
});

export const statusChangeSchema = z.object({ status: statusSchema });
export const rescheduleSchema = z.object({ date: dateStr, time: timeStr });

// ---------------- Patients ----------------

const currentYear = new Date().getFullYear();

export const patientCreateSchema = z.object({
  name: z.string().trim().min(3, "الاسم قصير جدًا").max(100, "الاسم طويل جدًا"),
  phone: z
    .string()
    .transform(normalizeEgyptianMobile)
    .pipe(z.string().regex(/^01[0125]\d{8}$/, "رقم الموبايل غير صالح (مثال: 01012345678)")),
  nationalId: z
    .string()
    .nullish()
    .transform((v) => normalizeDigits(v ?? ""))
    .pipe(z.union([z.literal(""), z.string().regex(/^\d{14}$/, "الرقم القومي يجب أن يكون 14 رقمًا")])),
  birthYear: z.coerce
    .number()
    .int("سنة الميلاد غير صالحة")
    .min(1900, "سنة الميلاد غير صالحة")
    .max(currentYear, "سنة الميلاد غير صالحة")
    .nullish()
    .transform((v) => v ?? null),
  gender: z
    .enum(["male", "female"])
    .nullish()
    .transform((v) => v ?? null),
  channelPref: channelSchema.default("whatsapp"),
  consentContact: z.boolean().default(false),
  consentAnalysis: z.boolean().default(false),
  notes: optionalText(1000),
});

export const patientSearchSchema = z.object({
  q: z.string().trim().max(100).default(""),
});

export const consentSchema = z.object({
  field: z.enum(["consent_contact", "consent_analysis"]),
  value: z.boolean(),
});

// ---------------- Risk ----------------

export const riskActionSchema = z.object({
  appointmentId: id,
  action: z.enum(["call", "remind", "waitlist", "confirm"]),
});

export const scoreInputSchema = z.object({
  leadDays: z.coerce.number().int().min(0).max(365).default(0),
  dayOfWeek: z.coerce.number().int().min(0).max(6).default(0),
  hour: z.coerce.number().int().min(0).max(23).default(10),
  visitType: visitTypeSchema.default("followup"),
  channel: channelSchema.default("whatsapp"),
  reschedules: z.coerce.number().int().min(0).max(20).default(0),
  priorNoShowRate: z.coerce.number().min(0).max(1).default(0),
  totalVisits: z.coerce.number().int().min(0).max(10_000).default(0),
  daysSinceLastVisit: z.coerce.number().int().min(0).max(36_500).nullable().default(null),
  doctorNoShowRate: z.coerce.number().min(0).max(1).default(0.15),
  confirmed: z.boolean().default(false),
  remindersSent: z.coerce.number().int().min(0).max(50).default(0),
});

// ---------------- Settings ----------------

export const settingsUpdateSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("thresholds"),
    value: z
      .object({
        medium: z.coerce.number().min(5, "قيم العتبات غير صالحة").max(94, "قيم العتبات غير صالحة"),
        high: z.coerce.number().min(6, "قيم العتبات غير صالحة").max(95, "قيم العتبات غير صالحة"),
      })
      .refine((v) => v.high > v.medium, "العتبة المرتفعة يجب أن تكون أكبر من المتوسطة"),
  }),
  z.object({
    type: z.literal("templates"),
    value: z
      .record(z.string().max(50), z.string().max(1000, "القالب أطول من 1000 حرف"))
      .refine((v) => Object.keys(v).length <= 20, "عدد القوالب كبير جدًا"),
  }),
  z.object({
    type: z.literal("user_role"),
    value: z.object({ userId: id, role: roleSchema }),
  }),
]);

export const dashboardQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).catch(7),
  branch: z.string().max(64).catch("all").default("all"),
  doctor: z.string().max(64).catch("all").default("all"),
});
