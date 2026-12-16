/**
 * Database schema (PostgreSQL, managed with Drizzle).
 *
 * Time conventions:
 * - Appointment times (`start_at`, `end_at`) are clinic wall-clock times stored
 *   as `timestamp` WITHOUT time zone, in the clinic's zone (Africa/Cairo).
 *   A 10:00 appointment stays at 10:00 even if DST rules change later.
 * - Times something happened (`created_at`, `updated_at`) are absolute instants
 *   stored as `timestamptz`.
 *
 * Two rules are enforced by constraints that Drizzle cannot express, so they live
 * in a hand-written migration (drizzle/0001_booking_constraints.sql): a doctor or
 * a patient can never have two active appointments that overlap in time.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AuditLog, RiskFactor, WeeklySchedule } from "../types";

type AuditActorRole = AuditLog["actorRole"];

// ---------------- Enums ----------------

export const roleEnum = pgEnum("role", ["admin", "manager", "reception", "doctor"]);
export const appointmentStatusEnum = pgEnum("appointment_status", [
  "booked",
  "confirmed",
  "arrived",
  "in_consultation",
  "completed",
  "no_show",
  "cancelled",
]);
export const visitTypeEnum = pgEnum("visit_type", ["first", "followup"]);
export const channelEnum = pgEnum("channel", ["whatsapp", "sms", "call", "online", "walkin"]);
export const riskBandEnum = pgEnum("risk_band", ["low", "medium", "high"]);
export const genderEnum = pgEnum("gender", ["male", "female"]);
export const waitlistStatusEnum = pgEnum("waitlist_status", ["waiting", "offered", "booked", "expired"]);
export const reminderStatusEnum = pgEnum("reminder_status", ["sent", "done", "failed"]);

// ---------------- Helpers ----------------

const uuidPk = () => text("id").primaryKey().default(sql`gen_random_uuid()::text`);
const createdAt = () =>
  timestamp("created_at", { withTimezone: true, mode: "string" }).notNull().defaultNow();

// ---------------- Tables ----------------

export const branches = pgTable("branches", {
  id: uuidPk(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
});

export const doctors = pgTable(
  "doctors",
  {
    id: uuidPk(),
    name: text("name").notNull(),
    specialty: text("specialty").notNull(),
    room: text("room").notNull(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    durationMin: integer("duration_min").notNull(),
    color: text("color").notNull(),
    maxPerDay: integer("max_per_day").notNull().default(28),
    /** Working hours per weekday: { "0": { start: "10:00", end: "14:00" }, ... } (0 = Sunday). */
    schedule: jsonb("schedule").$type<WeeklySchedule>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("doctors_duration_check", sql`${t.durationMin} BETWEEN 5 AND 240`)]
);

export const users = pgTable(
  "users",
  {
    id: uuidPk(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: roleEnum("role").notNull(),
    doctorId: text("doctor_id").references(() => doctors.id),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    avatarColor: text("avatar_color").notNull().default("#0F766E"),
    /** Deactivated users cannot log in; their history stays intact. */
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
    // A doctor account must be linked to a doctor profile.
    check("users_doctor_link", sql`${t.role} <> 'doctor' OR ${t.doctorId} IS NOT NULL`),
  ]
);

export const patients = pgTable(
  "patients",
  {
    id: uuidPk(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    nationalId: text("national_id").notNull().default(""),
    /** Null when unknown (e.g. a quick registration from the booking drawer). */
    birthYear: integer("birth_year"),
    gender: genderEnum("gender"),
    channelPref: channelEnum("channel_pref").notNull().default("whatsapp"),
    // Consent is opt-in: nothing is assumed.
    consentContact: boolean("consent_contact").notNull().default(false),
    consentAnalysis: boolean("consent_analysis").notNull().default(false),
    notes: text("notes").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    index("patients_name_idx").on(t.name),
    index("patients_phone_idx").on(t.phone),
    check("patients_birth_year_check", sql`${t.birthYear} IS NULL OR ${t.birthYear} BETWEEN 1900 AND 2100`),
  ]
);

export const appointments = pgTable(
  "appointments",
  {
    id: uuidPk(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id),
    doctorId: text("doctor_id")
      .notNull()
      .references(() => doctors.id),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id),
    startAt: timestamp("start_at", { mode: "string" }).notNull(),
    endAt: timestamp("end_at", { mode: "string" }).notNull(),
    status: appointmentStatusEnum("status").notNull().default("booked"),
    visitType: visitTypeEnum("visit_type").notNull().default("followup"),
    channel: channelEnum("channel").notNull().default("whatsapp"),
    riskScore: integer("risk_score").notNull().default(0),
    riskBand: riskBandEnum("risk_band").notNull().default("low"),
    riskFactors: jsonb("risk_factors").$type<RiskFactor[]>().notNull().default([]),
    modelVersion: text("model_version").notNull(),
    leadDays: integer("lead_days").notNull().default(0),
    reschedules: integer("reschedules").notNull().default(0),
    remindersSent: integer("reminders_sent").notNull().default(0),
    confirmed: boolean("confirmed").notNull().default(false),
    waitMinutes: integer("wait_minutes"),
    notes: text("notes").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [
    index("appointments_start_idx").on(t.startAt),
    index("appointments_doctor_start_idx").on(t.doctorId, t.startAt),
    index("appointments_patient_start_idx").on(t.patientId, t.startAt),
    check("appointments_time_order", sql`${t.endAt} > ${t.startAt}`),
    check("appointments_risk_range", sql`${t.riskScore} BETWEEN 0 AND 100`),
    check("appointments_counters", sql`${t.reschedules} >= 0 AND ${t.remindersSent} >= 0`),
  ]
);

export const waitlist = pgTable(
  "waitlist",
  {
    id: uuidPk(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    doctorId: text("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    preferredDate: date("preferred_date", { mode: "string" }).notNull(),
    preferredTime: text("preferred_time").notNull().default(""),
    status: waitlistStatusEnum("status").notNull().default("waiting"),
    createdAt: createdAt(),
  },
  (t) => [
    index("waitlist_status_idx").on(t.status),
    // A patient can wait for at most one slot at a time.
    uniqueIndex("waitlist_one_waiting_per_patient")
      .on(t.patientId)
      .where(sql`${t.status} = 'waiting'`),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuidPk(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull(),
    /** A staff role, or "patient" (self-service link) or "system". */
    actorRole: text("actor_role").$type<AuditActorRole>().notNull(),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull().default(""),
    details: text("details").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_logs_created_idx").on(t.createdAt),
    check(
      "audit_logs_actor_role_check",
      sql`${t.actorRole} IN ('admin', 'manager', 'reception', 'doctor', 'patient', 'system')`
    ),
  ]
);

export const reminders = pgTable(
  "reminders",
  {
    id: uuidPk(),
    appointmentId: text("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    channel: channelEnum("channel").notNull(),
    status: reminderStatusEnum("status").notNull().default("sent"),
    createdAt: createdAt(),
  },
  (t) => [
    index("reminders_appointment_idx").on(t.appointmentId),
    index("reminders_created_idx").on(t.createdAt),
  ]
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/**
 * Server-side sessions. The cookie holds a random token; only its SHA-256 hash
 * is stored here, so a leaked database cannot be used to log in. Deleting a row
 * logs that device out immediately.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256(token), hex
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "string" }).notNull(),
    userAgent: text("user_agent").notNull().default(""),
    ip: text("ip").notNull().default(""),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)]
);

/** Every login attempt, used for rate limiting and lockout. */
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: uuidPk(),
    email: text("email").notNull(),
    ip: text("ip").notNull().default(""),
    success: boolean("success").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("login_attempts_email_ip_idx").on(t.email, t.ip, t.createdAt),
    index("login_attempts_ip_idx").on(t.ip, t.createdAt),
  ]
);

/**
 * Self-service links sent to patients ("confirm or cancel your appointment").
 * The link carries a random token; only its SHA-256 hash is stored. A link works
 * until the appointment starts.
 */
export const appointmentLinks = pgTable(
  "appointment_links",
  {
    id: text("id").primaryKey(), // sha256(token), hex
    appointmentId: text("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "string" }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true, mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [index("appointment_links_appointment_idx").on(t.appointmentId)]
);
