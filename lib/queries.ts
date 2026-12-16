/**
 * Data access and booking logic. Every function here talks to PostgreSQL
 * through Drizzle and returns plain objects shaped like the types in ./types.
 */
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  ne,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { getDb, type Conn } from "./db";
import {
  appointmentLinks,
  appointments,
  auditLogs,
  branches,
  doctors,
  patients,
  reminders,
  settings,
  users,
  waitlist,
} from "./db/schema";
import type {
  Appointment,
  AppointmentStatus,
  AuditLog,
  Branch,
  Channel,
  Doctor,
  DoctorUtil,
  HeatCell,
  Insight,
  Kpis,
  Patient,
  Role,
  TrendPoint,
  User,
  VisitType,
  WaitlistEntry,
} from "./types";
import { addDays, addMinutes, diffDays, displayDateAr, nowStamp, slotsForDay, todayStr, weekdayOf } from "./time";
import { buildReminder, DEFAULT_TEMPLATES, smsUrl, whatsAppUrl } from "./messaging";
import { scoreNoShow, MODEL_VERSION, DEFAULT_THRESHOLDS, bandFor, suggestedAction, type ScoreResult } from "./ml";
import { maskPhone, riskOf, STATUS_LABEL } from "./format";
import { ACTIVE_STATUSES, RESCHEDULABLE_STATUSES, checkBookingSlot, checkStatusChange } from "./rules";

export const CLINIC_TZ = "Africa/Cairo";

/** Result of a write that can fail for a business reason. `status` is the HTTP status to return. */
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

// ---------------- SQL helpers ----------------

/** Clinic wall-clock timestamp column -> "YYYY-MM-DD HH:MM". */
const localStamp = (col: AnyColumn | SQL) => sql<string>`to_char(${col}, 'YYYY-MM-DD HH24:MI')`;

/** timestamptz column -> clinic-local "YYYY-MM-DD HH:MM". */
const cairoStamp = (col: AnyColumn | SQL) =>
  sql<string>`to_char(${col} AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')`;

/** Clinic-local "YYYY-MM-DD HH:MM" -> timestamptz, for comparing or inserting instants. */
export const cairoInstant = (stamp: string) => sql`(${stamp}::timestamp AT TIME ZONE 'Africa/Cairo')`;

/** Finds the PostgreSQL error behind a (possibly wrapped) driver error. */
function pgError(e: unknown): { code: string; constraint?: string } | null {
  let cur: unknown = e;
  for (let i = 0; i < 4 && cur && typeof cur === "object"; i++) {
    const c = cur as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof c.code === "string" && /^[0-9A-Z]{5}$/.test(c.code)) {
      return { code: c.code, constraint: typeof c.constraint === "string" ? c.constraint : undefined };
    }
    cur = c.cause;
  }
  return null;
}

/** Maps a double-booking constraint violation to a message, or null for any other error. */
function overlapMessage(e: unknown): string | null {
  const err = pgError(e);
  if (err?.code !== "23P01") return null;
  if (err.constraint === "appointments_no_patient_overlap") return "للمريض موعد آخر في نفس الوقت";
  return "هذا الوقت محجوز مسبقًا لنفس الطبيب";
}

// ---------------- Settings ----------------

export async function getSetting<T>(key: string, fallback: T, conn?: Conn): Promise<T> {
  const db = conn ?? (await getDb());
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).limit(1);
  return row ? (row.value as T) : fallback;
}

export async function setSetting(key: string, value: unknown, conn?: Conn): Promise<void> {
  const db = conn ?? (await getDb());
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export function getThresholds(conn?: Conn) {
  return getSetting("thresholds", DEFAULT_THRESHOLDS, conn);
}

// ---------------- Users ----------------

const userFields = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  doctorId: users.doctorId,
  branchId: users.branchId,
  avatarColor: users.avatarColor,
};

export async function getUserById(id: string): Promise<User | null> {
  const db = await getDb();
  const [row] = await db.select(userFields).from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

export async function getUserForLogin(
  email: string
): Promise<(User & { passwordHash: string; active: boolean }) | null> {
  const db = await getDb();
  const [row] = await db
    .select({ ...userFields, passwordHash: users.passwordHash, active: users.active })
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return row ?? null;
}

export async function setUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
  const db = await getDb();
  await db.update(users).set({ passwordHash }).where(eq(users.id, userId));
}

export type ManagedUser = User & { active: boolean };

export async function listUsers(): Promise<ManagedUser[]> {
  const db = await getDb();
  return db
    .select({ ...userFields, active: users.active })
    .from(users)
    .orderBy(asc(users.createdAt), asc(users.id));
}

export async function getManagedUser(id: string): Promise<ManagedUser | null> {
  const db = await getDb();
  const [row] = await db.select({ ...userFields, active: users.active }).from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

export async function getUserPasswordHash(id: string): Promise<string | null> {
  const db = await getDb();
  const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, id)).limit(1);
  return row?.hash ?? null;
}

const AVATAR_COLORS = ["#0F766E", "#0369A1", "#7C3AED", "#B45309", "#BE123C", "#4D7C0F"];

export interface CreateUserInput {
  name: string;
  email: string;
  role: Role;
  doctorId: string | null;
  branchId: string;
  passwordHash: string;
}

export async function createUser(input: CreateUserInput): Promise<Result<{ user: ManagedUser }>> {
  const db = await getDb();
  if (input.doctorId && !(await getDoctor(input.doctorId))) {
    return { ok: false, error: "ملف الطبيب غير موجود", status: 400 };
  }
  try {
    const [row] = await db
      .insert(users)
      .values({
        ...input,
        // Only doctor accounts are linked to a doctor profile.
        doctorId: input.role === "doctor" ? input.doctorId : null,
        avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
      })
      .returning({ id: users.id });
    return { ok: true, user: (await getManagedUser(row.id))! };
  } catch (e) {
    const err = pgError(e);
    if (err?.code === "23505") return { ok: false, error: "هذا البريد الإلكتروني مستخدم بالفعل", status: 409 };
    if (err?.code === "23503") return { ok: false, error: "الفرع غير موجود", status: 400 };
    throw e;
  }
}

export async function updateUserRole(userId: string, role: Role): Promise<Result<{ name: string }>> {
  const db = await getDb();
  const [target] = await db
    .select({ name: users.name, doctorId: users.doctorId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!target) return { ok: false, error: "المستخدم غير موجود", status: 404 };
  if (role === "doctor" && !target.doctorId) {
    return { ok: false, error: "لا يمكن منح دور الطبيب لمستخدم غير مرتبط بملف طبيب", status: 400 };
  }
  await db.update(users).set({ role }).where(eq(users.id, userId));
  return { ok: true, name: target.name };
}

export async function setUserActive(userId: string, active: boolean): Promise<Result<{ name: string }>> {
  const db = await getDb();
  const [row] = await db.update(users).set({ active }).where(eq(users.id, userId)).returning({ name: users.name });
  if (!row) return { ok: false, error: "المستخدم غير موجود", status: 404 };
  return { ok: true, name: row.name };
}

// ---------------- Doctors & branches ----------------

const doctorFields = {
  id: doctors.id,
  name: doctors.name,
  specialty: doctors.specialty,
  room: doctors.room,
  branchId: doctors.branchId,
  durationMin: doctors.durationMin,
  color: doctors.color,
  maxPerDay: doctors.maxPerDay,
  schedule: doctors.schedule,
};

export async function listDoctors(): Promise<Doctor[]> {
  const db = await getDb();
  return db.select(doctorFields).from(doctors).orderBy(asc(doctors.createdAt), asc(doctors.id));
}

export async function getDoctor(id: string): Promise<Doctor | null> {
  const db = await getDb();
  const [row] = await db.select(doctorFields).from(doctors).where(eq(doctors.id, id)).limit(1);
  return row ?? null;
}

export type DoctorInput = Omit<Doctor, "id">;

export async function createDoctor(input: DoctorInput): Promise<Result<{ doctor: Doctor }>> {
  const db = await getDb();
  try {
    const [row] = await db.insert(doctors).values(input).returning({ id: doctors.id });
    return { ok: true, doctor: (await getDoctor(row.id))! };
  } catch (e) {
    if (pgError(e)?.code === "23503") return { ok: false, error: "الفرع غير موجود", status: 400 };
    throw e;
  }
}

/** Changes apply to new bookings only; existing appointments keep their times. */
export async function updateDoctor(id: string, input: DoctorInput): Promise<Result<{ doctor: Doctor }>> {
  const db = await getDb();
  try {
    const rows = await db.update(doctors).set(input).where(eq(doctors.id, id)).returning({ id: doctors.id });
    if (!rows.length) return { ok: false, error: "الطبيب غير موجود", status: 404 };
    return { ok: true, doctor: (await getDoctor(id))! };
  } catch (e) {
    if (pgError(e)?.code === "23503") return { ok: false, error: "الفرع غير موجود", status: 400 };
    throw e;
  }
}

export async function listBranches(): Promise<Branch[]> {
  const db = await getDb();
  return db.select().from(branches).orderBy(asc(branches.id));
}

// ---------------- Appointments ----------------

const appointmentFields = {
  id: appointments.id,
  patientId: appointments.patientId,
  doctorId: appointments.doctorId,
  branchId: appointments.branchId,
  start: localStamp(appointments.startAt),
  end: localStamp(appointments.endAt),
  status: appointments.status,
  visitType: appointments.visitType,
  channel: appointments.channel,
  riskScore: appointments.riskScore,
  riskBand: appointments.riskBand,
  riskFactors: appointments.riskFactors,
  modelVersion: appointments.modelVersion,
  leadDays: appointments.leadDays,
  reschedules: appointments.reschedules,
  remindersSent: appointments.remindersSent,
  confirmed: appointments.confirmed,
  waitMinutes: appointments.waitMinutes,
  notes: appointments.notes,
  createdAt: cairoStamp(appointments.createdAt),
  patientName: patients.name,
  patientPhone: patients.phone,
  doctorName: doctors.name,
  doctorSpecialty: doctors.specialty,
  doctorColor: doctors.color,
  room: doctors.room,
};

function selectAppointments(db: Conn) {
  return db
    .select(appointmentFields)
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId));
}

export interface AppointmentQuery {
  date?: string;
  from?: string;
  to?: string;
  doctorId?: string;
  patientId?: string;
  statuses?: AppointmentStatus[];
  branchId?: string;
  limit?: number;
}

function appointmentConditions(q: AppointmentQuery): SQL | undefined {
  const conds: SQL[] = [];
  if (q.date) {
    conds.push(gte(appointments.startAt, `${q.date} 00:00`));
    conds.push(lt(appointments.startAt, `${addDays(q.date, 1)} 00:00`));
  }
  if (q.from) conds.push(gte(appointments.startAt, q.from));
  if (q.to) conds.push(lte(appointments.startAt, q.to));
  if (q.doctorId) conds.push(eq(appointments.doctorId, q.doctorId));
  if (q.patientId) conds.push(eq(appointments.patientId, q.patientId));
  if (q.branchId) conds.push(eq(appointments.branchId, q.branchId));
  if (q.statuses?.length) conds.push(inArray(appointments.status, q.statuses));
  return and(...conds);
}

export async function listAppointments(q: AppointmentQuery = {}): Promise<Appointment[]> {
  const db = await getDb();
  const query = selectAppointments(db)
    .where(appointmentConditions(q))
    .orderBy(asc(appointments.startAt), asc(appointments.id))
    .$dynamic();
  return q.limit ? query.limit(q.limit) : query;
}

export async function getAppointment(id: string): Promise<Appointment | null> {
  const db = await getDb();
  const [row] = await selectAppointments(db).where(eq(appointments.id, id)).limit(1);
  return row ?? null;
}

async function findOverlap(
  column: typeof appointments.doctorId | typeof appointments.patientId,
  value: string,
  start: string,
  end: string,
  excludeId?: string
): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(column, value),
        inArray(appointments.status, ACTIVE_STATUSES),
        lt(appointments.startAt, end),
        gt(appointments.endAt, start),
        excludeId ? ne(appointments.id, excludeId) : undefined
      )
    )
    .limit(1);
  return rows.length > 0;
}

export function findConflict(doctorId: string, start: string, end: string, excludeId?: string) {
  return findOverlap(appointments.doctorId, doctorId, start, end, excludeId);
}

export function findPatientConflict(patientId: string, start: string, end: string, excludeId?: string) {
  return findOverlap(appointments.patientId, patientId, start, end, excludeId);
}

/** Slots of one doctor on one day, with availability for the doctor and (optionally) the patient. */
export async function listSlots(
  doctor: Doctor,
  date: string,
  patientId?: string
): Promise<{ time: string; available: boolean }[]> {
  const slots = slotsForDay(doctor.schedule, weekdayOf(date), doctor.durationMin);
  const [booked, patientBooked] = await Promise.all([
    listAppointments({ date, doctorId: doctor.id, statuses: ACTIVE_STATUSES }),
    patientId ? listAppointments({ date, patientId, statuses: ACTIVE_STATUSES }) : Promise.resolve([]),
  ]);
  const now = nowStamp();
  return slots.map((time) => {
    const start = `${date} ${time}`;
    const end = addMinutes(start, doctor.durationMin);
    const taken = [...booked, ...patientBooked].some((b) => b.start < end && b.end > start);
    return { time, available: !taken && end > now };
  });
}

// ---------------- Patients ----------------

/**
 * Attendance statistics are computed from the appointments table on every read,
 * never stored on the patient, so they can never drift out of date.
 */
function patientStats(db: Conn, now: string) {
  const active = sql`${appointments.status} IN ('booked', 'confirmed', 'arrived', 'in_consultation')`;
  return db
    .select({
      patientId: appointments.patientId,
      completed: sql<number>`count(*) FILTER (WHERE ${appointments.status} = 'completed')::int`.as("completed"),
      noShows: sql<number>`count(*) FILTER (WHERE ${appointments.status} = 'no_show')::int`.as("no_shows"),
      lastVisit: sql<string | null>`to_char(max(${appointments.startAt}) FILTER (WHERE ${appointments.status} = 'completed'), 'YYYY-MM-DD HH24:MI')`.as(
        "last_visit"
      ),
      upcomingCount: sql<number>`count(*) FILTER (WHERE ${appointments.startAt} >= ${now} AND ${active})::int`.as(
        "upcoming_count"
      ),
      upcomingRisk: sql<number | null>`max(${appointments.riskScore}) FILTER (WHERE ${appointments.startAt} >= ${now} AND ${active})`.as(
        "upcoming_risk"
      ),
    })
    .from(appointments)
    .groupBy(appointments.patientId)
    .as("stats");
}

async function selectPatients(where: SQL | undefined, limit?: number): Promise<Patient[]> {
  const db = await getDb();
  const stats = patientStats(db, nowStamp());
  const query = db
    .select({
      id: patients.id,
      name: patients.name,
      phone: patients.phone,
      nationalId: patients.nationalId,
      birthYear: patients.birthYear,
      gender: patients.gender,
      channelPref: patients.channelPref,
      consentContact: patients.consentContact,
      consentAnalysis: patients.consentAnalysis,
      notes: patients.notes,
      createdAt: cairoStamp(patients.createdAt),
      completed: sql<number>`coalesce(${stats.completed}, 0)`.mapWith(Number),
      noShows: sql<number>`coalesce(${stats.noShows}, 0)`.mapWith(Number),
      lastVisit: stats.lastVisit,
      upcomingCount: sql<number>`coalesce(${stats.upcomingCount}, 0)`.mapWith(Number),
      upcomingRisk: sql<number | null>`${stats.upcomingRisk}`,
    })
    .from(patients)
    .leftJoin(stats, eq(stats.patientId, patients.id))
    .where(where)
    .orderBy(asc(patients.name), asc(patients.id))
    .$dynamic();
  const rows = limit ? await query.limit(limit) : await query;

  return rows.map(({ completed, noShows, upcomingRisk, ...p }) => {
    const finished = completed + noShows;
    const noShowRate = finished ? noShows / finished : 0;
    return {
      ...p,
      noShowRate,
      totalVisits: completed,
      riskBand: upcomingRisk != null ? riskOf(Number(upcomingRisk)) : riskOf(noShowRate * 100),
    };
  });
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Patients of one doctor: anyone with at least one appointment with them. */
function patientsOfDoctor(db: Conn, doctorId: string): SQL {
  return inArray(
    patients.id,
    db.select({ id: appointments.patientId }).from(appointments).where(eq(appointments.doctorId, doctorId))
  );
}

export async function listPatients(
  search = "",
  opts: { doctorId?: string | null; limit?: number } = {}
): Promise<Patient[]> {
  const db = await getDb();
  const term = search.trim();
  const like = `%${escapeLike(term)}%`;
  return selectPatients(
    and(
      term ? or(ilike(patients.name, like), ilike(patients.phone, like), ilike(patients.id, like)) : undefined,
      opts.doctorId ? patientsOfDoctor(db, opts.doctorId) : undefined
    ),
    opts.limit
  );
}

export async function getPatient(id: string): Promise<Patient | null> {
  const [patient] = await selectPatients(eq(patients.id, id), 1);
  return patient ?? null;
}

export async function doctorHasPatient(doctorId: string, patientId: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(eq(appointments.doctorId, doctorId), eq(appointments.patientId, patientId)))
    .limit(1);
  return rows.length > 0;
}

export interface CreatePatientInput {
  name: string;
  phone: string;
  nationalId: string;
  birthYear: number | null;
  gender: "male" | "female" | null;
  channelPref: Channel;
  consentContact: boolean;
  consentAnalysis: boolean;
  notes: string;
}

export async function createPatient(input: CreatePatientInput): Promise<Patient> {
  const db = await getDb();
  const [row] = await db.insert(patients).values(input).returning({ id: patients.id });
  return (await getPatient(row.id))!;
}

export type UpdatePatientInput = Omit<CreatePatientInput, "consentContact" | "consentAnalysis">;

export async function updatePatient(id: string, input: UpdatePatientInput): Promise<Patient | null> {
  const db = await getDb();
  const rows = await db.update(patients).set(input).where(eq(patients.id, id)).returning({ id: patients.id });
  return rows.length ? getPatient(id) : null;
}

export async function updatePatientConsent(
  id: string,
  field: "consent_contact" | "consent_analysis",
  value: boolean
): Promise<boolean> {
  const db = await getDb();
  const set = field === "consent_contact" ? { consentContact: value } : { consentAnalysis: value };
  const rows = await db.update(patients).set(set).where(eq(patients.id, id)).returning({ id: patients.id });
  return rows.length > 0;
}

// ---------------- Risk scoring ----------------

export async function doctorNoShowRate(doctorId: string): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({
      rate: sql<number | null>`avg(CASE WHEN ${appointments.status} = 'no_show' THEN 1.0 ELSE 0.0 END)::float8`,
    })
    .from(appointments)
    .where(and(eq(appointments.doctorId, doctorId), inArray(appointments.status, ["completed", "no_show"])));
  return row?.rate == null ? 0.15 : Number(row.rate);
}

/** Scores one appointment from the patient's current history and the doctor's no-show rate. */
export async function scoreAppointment(params: {
  patient: Patient;
  doctorId: string;
  date: string;
  time: string;
  visitType: VisitType;
  channel: Channel;
  reschedules: number;
  confirmed: boolean;
  remindersSent: number;
}): Promise<ScoreResult> {
  const [doctorRate, thresholds] = await Promise.all([doctorNoShowRate(params.doctorId), getThresholds()]);
  const { patient } = params;
  return scoreNoShow(
    {
      leadDays: Math.max(0, diffDays(todayStr(), params.date)),
      dayOfWeek: weekdayOf(params.date),
      hour: Number(params.time.split(":")[0]),
      visitType: params.visitType,
      channel: params.channel,
      reschedules: params.reschedules,
      priorNoShowRate: patient.noShowRate,
      totalVisits: patient.totalVisits,
      daysSinceLastVisit: patient.lastVisit ? diffDays(patient.lastVisit.slice(0, 10), params.date) : null,
      doctorNoShowRate: doctorRate,
      confirmed: params.confirmed,
      remindersSent: params.remindersSent,
    },
    thresholds
  );
}

// ---------------- Booking ----------------

export interface CreateAppointmentInput {
  patientId: string;
  doctorId: string;
  date: string;
  time: string;
  visitType: VisitType;
  channel: Channel;
  notes: string;
}

export async function createAppointment(input: CreateAppointmentInput): Promise<Result<{ appointment: Appointment }>> {
  const [doctor, patient] = await Promise.all([getDoctor(input.doctorId), getPatient(input.patientId)]);
  if (!doctor || !patient) return { ok: false, error: "الطبيب أو المريض غير موجود", status: 404 };

  const slotError = checkBookingSlot(doctor, input.date, input.time, nowStamp());
  if (slotError) return { ok: false, error: slotError, status: 400 };

  const start = `${input.date} ${input.time}`;
  const end = addMinutes(start, doctor.durationMin);
  // Friendly early checks. The database constraints below are the real guarantee.
  if (await findConflict(doctor.id, start, end)) {
    return { ok: false, error: "هذا الوقت محجوز مسبقًا لنفس الطبيب", status: 409 };
  }
  if (await findPatientConflict(patient.id, start, end)) {
    return { ok: false, error: "للمريض موعد آخر في نفس الوقت", status: 409 };
  }

  const risk = await scoreAppointment({
    patient,
    doctorId: doctor.id,
    date: input.date,
    time: input.time,
    visitType: input.visitType,
    channel: input.channel,
    reschedules: 0,
    confirmed: false,
    remindersSent: 0,
  });

  const db = await getDb();
  try {
    const [row] = await db
      .insert(appointments)
      .values({
        patientId: patient.id,
        doctorId: doctor.id,
        branchId: doctor.branchId,
        startAt: start,
        endAt: end,
        status: "booked",
        visitType: input.visitType,
        channel: input.channel,
        riskScore: risk.score,
        riskBand: risk.band,
        riskFactors: risk.factors,
        modelVersion: risk.modelVersion,
        leadDays: Math.max(0, diffDays(todayStr(), input.date)),
        notes: input.notes,
      })
      .returning({ id: appointments.id });
    return { ok: true, appointment: (await getAppointment(row.id))! };
  } catch (e) {
    const message = overlapMessage(e);
    if (message) return { ok: false, error: message, status: 409 };
    throw e;
  }
}

export async function rescheduleAppointment(
  id: string,
  date: string,
  time: string
): Promise<Result<{ appointment: Appointment }>> {
  const appt = await getAppointment(id);
  if (!appt) return { ok: false, error: "الموعد غير موجود", status: 404 };
  if (!RESCHEDULABLE_STATUSES.includes(appt.status)) {
    return { ok: false, error: `لا يمكن إعادة جدولة موعد حالته «${STATUS_LABEL[appt.status]}»`, status: 400 };
  }
  const [doctor, patient] = await Promise.all([getDoctor(appt.doctorId), getPatient(appt.patientId)]);
  if (!doctor || !patient) return { ok: false, error: "الطبيب أو المريض غير موجود", status: 404 };

  const slotError = checkBookingSlot(doctor, date, time, nowStamp());
  if (slotError) return { ok: false, error: slotError, status: 400 };

  const start = `${date} ${time}`;
  const end = addMinutes(start, doctor.durationMin);
  if (start === appt.start) return { ok: false, error: "اختر وقتًا مختلفًا عن الموعد الحالي", status: 400 };
  if (await findConflict(doctor.id, start, end, id)) {
    return { ok: false, error: "هذا الوقت محجوز مسبقًا لنفس الطبيب", status: 409 };
  }
  if (await findPatientConflict(patient.id, start, end, id)) {
    return { ok: false, error: "للمريض موعد آخر في نفس الوقت", status: 409 };
  }

  const risk = await scoreAppointment({
    patient,
    doctorId: doctor.id,
    date,
    time,
    visitType: appt.visitType,
    channel: appt.channel,
    reschedules: appt.reschedules + 1,
    confirmed: false,
    remindersSent: 0,
  });

  const db = await getDb();
  try {
    await db
      .update(appointments)
      .set({
        startAt: start,
        endAt: end,
        leadDays: Math.max(0, diffDays(todayStr(), date)),
        reschedules: sql`${appointments.reschedules} + 1`,
        status: "booked",
        confirmed: false,
        remindersSent: 0,
        riskScore: risk.score,
        riskBand: risk.band,
        riskFactors: risk.factors,
        modelVersion: risk.modelVersion,
      })
      .where(eq(appointments.id, id));
  } catch (e) {
    const message = overlapMessage(e);
    if (message) return { ok: false, error: message, status: 409 };
    throw e;
  }
  return { ok: true, appointment: (await getAppointment(id))! };
}

/** Validates a status change and computes the new fields, without writing anything. */
async function planStatusChange(appt: Appointment, status: AppointmentStatus): Promise<Result<{ set: Partial<typeof appointments.$inferInsert> }>> {
  const error = checkStatusChange(appt, status, nowStamp());
  if (error) return { ok: false, error, status: 400 };

  const nowConfirmed = ["confirmed", "arrived", "in_consultation", "completed"].includes(status);
  const remindersSent = nowConfirmed ? Math.max(1, appt.remindersSent) : appt.remindersSent;
  const set: Partial<typeof appointments.$inferInsert> = {
    status,
    confirmed: nowConfirmed || appt.confirmed,
    remindersSent,
  };

  // Confirmation is the strongest protective signal: rescore when it first happens.
  if (nowConfirmed && !appt.confirmed) {
    const patient = await getPatient(appt.patientId);
    if (patient) {
      const risk = await scoreAppointment({
        patient,
        doctorId: appt.doctorId,
        date: appt.start.slice(0, 10),
        time: appt.start.slice(11, 16),
        visitType: appt.visitType,
        channel: appt.channel,
        reschedules: appt.reschedules,
        confirmed: true,
        remindersSent,
      });
      Object.assign(set, { riskScore: risk.score, riskBand: risk.band, riskFactors: risk.factors });
    }
  }
  return { ok: true, set };
}

async function applyStatusChange(
  conn: Conn,
  id: string,
  set: Partial<typeof appointments.$inferInsert>
): Promise<Result<object>> {
  try {
    await conn.update(appointments).set(set).where(eq(appointments.id, id));
    return { ok: true };
  } catch (e) {
    // e.g. re-activating a cancelled appointment whose slot was taken meanwhile.
    const message = overlapMessage(e);
    if (message) return { ok: false, error: message, status: 409 };
    throw e;
  }
}

export async function updateAppointmentStatus(
  id: string,
  status: AppointmentStatus
): Promise<Result<{ appointment: Appointment; waitlistMatch: WaitlistMatch | null }>> {
  const appt = await getAppointment(id);
  if (!appt) return { ok: false, error: "الموعد غير موجود", status: 404 };
  const plan = await planStatusChange(appt, status);
  if (!plan.ok) return plan;
  const applied = await applyStatusChange(await getDb(), id, plan.set);
  if (!applied.ok) return applied;
  const updated = (await getAppointment(id))!;
  // A cancelled future slot is offered to someone on the waitlist.
  const waitlistMatch = status === "cancelled" ? await findWaitlistMatch(updated) : null;
  return { ok: true, appointment: updated, waitlistMatch };
}

// ---------------- Risk center actions ----------------

export async function listUpcomingRisk(limit = 60): Promise<Appointment[]> {
  const db = await getDb();
  return selectAppointments(db)
    .where(
      and(
        gte(appointments.startAt, `${todayStr()} 00:00`),
        inArray(appointments.status, ["booked", "confirmed"])
      )
    )
    .orderBy(desc(appointments.riskScore), asc(appointments.startAt))
    .limit(limit);
}

export type RiskAction = "call" | "remind" | "waitlist" | "confirm";

export async function recordRiskAction(
  appointmentId: string,
  action: RiskAction,
  opts: { baseUrl: string }
): Promise<Result<{ channel?: "sms" | "whatsapp"; message?: string; messageUrl?: string }>> {
  const appt = await getAppointment(appointmentId);
  if (!appt) return { ok: false, error: "الموعد غير موجود", status: 404 };
  const patient = await getPatient(appt.patientId);
  if (!patient) return { ok: false, error: "المريض غير موجود", status: 404 };

  if ((action === "call" || action === "remind") && !patient.consentContact) {
    return { ok: false, error: "لا توجد موافقة تواصل مسجلة لهذا المريض", status: 409 };
  }

  const db = await getDb();

  if (action === "call" || action === "confirm") {
    const plan = appt.status === "confirmed" ? null : await planStatusChange(appt, "confirmed");
    if (plan && !plan.ok) return plan;
    // The confirmation and its log entry are written together or not at all.
    return db.transaction(async (tx) => {
      if (plan) {
        const applied = await applyStatusChange(tx, appointmentId, plan.set);
        if (!applied.ok) return applied;
      }
      await tx.insert(reminders).values({ appointmentId, channel: "call", status: "done" });
      return { ok: true } as const;
    });
  }

  if (action === "remind") {
    if (!["booked", "confirmed"].includes(appt.status)) {
      return { ok: false, error: "لا يمكن إرسال تذكير لموعد بهذه الحالة", status: 400 };
    }
    if (appt.start <= nowStamp()) return { ok: false, error: "الموعد بدأ بالفعل", status: 400 };

    const [branchRows, saved] = await Promise.all([
      db.select({ name: branches.name }).from(branches).where(eq(branches.id, appt.branchId)).limit(1),
      getSetting<Record<string, string>>("templates", {}),
    ]);
    const viaSms = patient.channelPref === "sms";
    const channel = viaSms ? "sms" : "whatsapp";

    const token = await db.transaction(async (tx) => {
      const t = await createAppointmentLink(tx, appointmentId, appt.start);
      await tx.insert(reminders).values({ appointmentId, channel, status: "sent" });
      await tx
        .update(appointments)
        .set({ remindersSent: sql`${appointments.remindersSent} + 1` })
        .where(eq(appointments.id, appointmentId));
      return t;
    });

    const key = viaSms ? "sms_reminder" : "whatsapp_reminder";
    const message = buildReminder(saved[key]?.trim() || DEFAULT_TEMPLATES[key], {
      patient: patient.name.split(" ")[0],
      doctor: appt.doctorName ?? "",
      date: displayDateAr(appt.start.slice(0, 10)),
      time: appt.start.slice(11, 16),
      branch: branchRows[0]?.name ?? "",
      link: `${opts.baseUrl}/c/${token}`,
    });
    const messageUrl = viaSms ? smsUrl(patient.phone, message) : whatsAppUrl(patient.phone, message);
    return { ok: true, channel, message, messageUrl };
  }

  // waitlist
  try {
    await db.insert(waitlist).values({
      patientId: appt.patientId,
      doctorId: appt.doctorId,
      preferredDate: appt.start.slice(0, 10),
      preferredTime: appt.start.slice(11, 16),
    });
  } catch (e) {
    if (pgError(e)?.code === "23505") {
      return { ok: false, error: "المريض موجود بالفعل في قائمة الانتظار", status: 409 };
    }
    throw e;
  }
  return { ok: true };
}

export async function countRemindersOn(date: string): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(reminders)
    .where(
      and(
        gte(reminders.createdAt, cairoInstant(`${date} 00:00`)),
        lt(reminders.createdAt, cairoInstant(`${addDays(date, 1)} 00:00`))
      )
    );
  return Number(row?.c ?? 0);
}

// ---------------- Waitlist ----------------

export async function listWaitlist(): Promise<WaitlistEntry[]> {
  const db = await getDb();
  return db
    .select({
      id: waitlist.id,
      patientId: waitlist.patientId,
      doctorId: waitlist.doctorId,
      preferredDate: waitlist.preferredDate,
      preferredTime: waitlist.preferredTime,
      status: waitlist.status,
      createdAt: cairoStamp(waitlist.createdAt),
      patientName: patients.name,
      doctorName: doctors.name,
    })
    .from(waitlist)
    .innerJoin(patients, eq(patients.id, waitlist.patientId))
    .innerJoin(doctors, eq(doctors.id, waitlist.doctorId))
    .where(eq(waitlist.status, "waiting"))
    .orderBy(asc(waitlist.createdAt), asc(waitlist.id));
}

export interface WaitlistMatch {
  id: string;
  patientId: string;
  patientName: string;
  preferredDate: string;
  preferredTime: string;
}

/**
 * The best waiting patient for a freed slot: same doctor, closest preferred
 * date, then first come first served. Patients already busy at that time are skipped.
 */
export async function findWaitlistMatch(appt: Appointment): Promise<WaitlistMatch | null> {
  if (appt.start <= nowStamp()) return null;
  const db = await getDb();
  const date = appt.start.slice(0, 10);
  const [row] = await db
    .select({
      id: waitlist.id,
      patientId: waitlist.patientId,
      patientName: patients.name,
      preferredDate: waitlist.preferredDate,
      preferredTime: waitlist.preferredTime,
    })
    .from(waitlist)
    .innerJoin(patients, eq(patients.id, waitlist.patientId))
    .where(
      and(
        eq(waitlist.doctorId, appt.doctorId),
        eq(waitlist.status, "waiting"),
        ne(waitlist.patientId, appt.patientId),
        sql`NOT EXISTS (
          SELECT 1 FROM ${appointments} busy
          WHERE busy.patient_id = ${waitlist.patientId}
            AND busy.status IN ('booked', 'confirmed', 'arrived', 'in_consultation')
            AND busy.start_at < ${appt.end}::timestamp
            AND busy.end_at > ${appt.start}::timestamp
        )`
      )
    )
    .orderBy(sql`abs(${waitlist.preferredDate} - ${date}::date)`, asc(waitlist.createdAt), asc(waitlist.id))
    .limit(1);
  return row ?? null;
}

/** Books a waiting patient into the slot a cancelled appointment freed. */
export async function bookFromWaitlist(
  waitlistId: string,
  cancelledId: string
): Promise<Result<{ appointment: Appointment; patientName: string }>> {
  const db = await getDb();
  const [entry] = await db
    .select({ patientId: waitlist.patientId, doctorId: waitlist.doctorId, status: waitlist.status })
    .from(waitlist)
    .where(eq(waitlist.id, waitlistId))
    .limit(1);
  if (!entry) return { ok: false, error: "طلب الانتظار غير موجود", status: 404 };
  if (entry.status !== "waiting") return { ok: false, error: "تم التعامل مع طلب الانتظار هذا بالفعل", status: 409 };

  const freed = await getAppointment(cancelledId);
  if (!freed || freed.status !== "cancelled") return { ok: false, error: "الموعد الأصلي غير ملغي", status: 400 };
  if (freed.doctorId !== entry.doctorId) return { ok: false, error: "طلب الانتظار لطبيب آخر", status: 400 };

  const patient = await getPatient(entry.patientId);
  if (!patient) return { ok: false, error: "المريض غير موجود", status: 404 };

  const created = await createAppointment({
    patientId: entry.patientId,
    doctorId: freed.doctorId,
    date: freed.start.slice(0, 10),
    time: freed.start.slice(11, 16),
    visitType: freed.visitType,
    channel: patient.channelPref,
    notes: "حجز من قائمة الانتظار",
  });
  if (!created.ok) return created;

  await db
    .update(waitlist)
    .set({ status: "booked" })
    .where(and(eq(waitlist.id, waitlistId), eq(waitlist.status, "waiting")));
  return { ok: true, appointment: created.appointment, patientName: patient.name };
}

// ---------------- Patient self-service links ----------------

const hashLinkToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Creates a confirm/cancel link for an appointment. It stops working when the appointment starts. */
async function createAppointmentLink(conn: Conn, appointmentId: string, start: string): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await conn.insert(appointmentLinks).values({
    id: hashLinkToken(token),
    appointmentId,
    expiresAt: sql`${cairoInstant(start)}`,
  });
  return token;
}

export interface PatientLinkView {
  status: AppointmentStatus;
  start: string;
  patientFirstName: string;
  doctorName: string;
  doctorSpecialty: string;
  branchName: string;
  branchAddress: string;
  branchPhone: string;
  canConfirm: boolean;
  canCancel: boolean;
}

async function resolveLink(token: string): Promise<{ linkId: string; appointment: Appointment } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const db = await getDb();
  const [link] = await db
    .select({ id: appointmentLinks.id, appointmentId: appointmentLinks.appointmentId })
    .from(appointmentLinks)
    .where(and(eq(appointmentLinks.id, hashLinkToken(token)), gt(appointmentLinks.expiresAt, sql`now()`)))
    .limit(1);
  if (!link) return null;
  const appointment = await getAppointment(link.appointmentId);
  return appointment ? { linkId: link.id, appointment } : null;
}

/** What a patient sees when opening their link, or null if it is invalid or expired. */
export async function getPatientLinkView(token: string): Promise<PatientLinkView | null> {
  const resolved = await resolveLink(token);
  if (!resolved) return null;
  const a = resolved.appointment;
  const db = await getDb();
  const [branch] = await db.select().from(branches).where(eq(branches.id, a.branchId)).limit(1);
  return {
    status: a.status,
    start: a.start,
    patientFirstName: (a.patientName ?? "").split(" ")[0],
    doctorName: a.doctorName ?? "",
    doctorSpecialty: a.doctorSpecialty ?? "",
    branchName: branch?.name ?? "",
    branchAddress: branch?.address ?? "",
    branchPhone: branch?.phone ?? "",
    canConfirm: a.status === "booked",
    canCancel: a.status === "booked" || a.status === "confirmed",
  };
}

/** A patient confirms or cancels through their link. Logged in the audit trail as the patient. */
export async function applyPatientLinkAction(
  token: string,
  action: "confirm" | "cancel"
): Promise<Result<{ view: PatientLinkView }>> {
  const resolved = await resolveLink(token);
  if (!resolved) return { ok: false, error: "الرابط غير صالح أو انتهت صلاحيته", status: 404 };
  const appt = resolved.appointment;

  const target: AppointmentStatus = action === "confirm" ? "confirmed" : "cancelled";
  const allowed = action === "confirm" ? appt.status === "booked" : ["booked", "confirmed"].includes(appt.status);
  if (!allowed) {
    return { ok: false, error: `لا يمكن تنفيذ هذا الإجراء، حالة الموعد الآن «${STATUS_LABEL[appt.status]}»`, status: 409 };
  }
  const plan = await planStatusChange(appt, target);
  if (!plan.ok) return plan;

  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const applied = await applyStatusChange(tx, appt.id, plan.set);
    if (!applied.ok) return applied;
    await tx.update(appointmentLinks).set({ usedAt: sql`now()` }).where(eq(appointmentLinks.id, resolved.linkId));
    await tx.insert(auditLogs).values({
      actorId: null,
      actorName: appt.patientName ?? "مريض",
      actorRole: "patient",
      action: action === "confirm" ? "تأكيد من المريض" : "إلغاء من المريض",
      entity: "appointment",
      entityId: appt.id,
      details: `${action === "confirm" ? "أكّد" : "ألغى"} المريض موعده مع ${appt.doctorName} يوم ${appt.start} عبر رابط التذكير`,
    });
    return { ok: true } as const;
  });
  if (!result.ok) return result;
  return { ok: true, view: (await getPatientLinkView(token))! };
}

// ---------------- Audit ----------------

export async function logAction(
  actorId: string | null,
  actorName: string,
  actorRole: AuditLog["actorRole"],
  action: string,
  entity: string,
  entityId: string,
  details: string
): Promise<void> {
  const db = await getDb();
  await db.insert(auditLogs).values({ actorId, actorName, actorRole, action, entity, entityId, details });
}

export async function listAudit(limit = 40, search = ""): Promise<AuditLog[]> {
  const db = await getDb();
  const term = search.trim();
  const like = `%${escapeLike(term)}%`;
  return db
    .select({
      id: auditLogs.id,
      actorName: auditLogs.actorName,
      actorRole: auditLogs.actorRole,
      action: auditLogs.action,
      entity: auditLogs.entity,
      entityId: auditLogs.entityId,
      details: auditLogs.details,
      createdAt: cairoStamp(auditLogs.createdAt),
    })
    .from(auditLogs)
    .where(
      term
        ? or(ilike(auditLogs.action, like), ilike(auditLogs.details, like), ilike(auditLogs.actorName, like))
        : undefined
    )
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}

export async function countAudit(): Promise<number> {
  const db = await getDb();
  const [row] = await db.select({ c: sql<number>`count(*)::int` }).from(auditLogs);
  return Number(row?.c ?? 0);
}

// ---------------- Dashboard ----------------

export interface DashboardData {
  kpis: Kpis;
  trend: TrendPoint[];
  heat: HeatCell[];
  doctors: DoctorUtil[];
  insights: Insight[];
}

const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

async function appointmentsInRange(from: string, to: string | null, branchId: string | null, doctorId: string | null, statuses?: AppointmentStatus[]) {
  const db = await getDb();
  return selectAppointments(db).where(
    and(
      gte(appointments.startAt, from),
      to ? lt(appointments.startAt, to) : undefined,
      branchId ? eq(appointments.branchId, branchId) : undefined,
      doctorId ? eq(appointments.doctorId, doctorId) : undefined,
      statuses?.length ? inArray(appointments.status, statuses) : undefined
    )
  );
}

export async function getDashboard(days = 7, branchId = "all", doctorId = "all"): Promise<DashboardData> {
  const today = todayStr();
  const from = addDays(today, -(days - 1));
  const to = addDays(today, 1);

  const doctorFilter = doctorId !== "all" ? doctorId : null;
  const branchFilter = branchId !== "all" ? branchId : null;

  const doctorsAll = (await listDoctors()).filter(
    (d) => (!doctorFilter || d.id === doctorFilter) && (!branchFilter || d.branchId === branchFilter)
  );

  const prevFrom = addDays(from, -days);
  const heatFrom = addDays(today, -29);
  const [scoped, prevScoped, heatScoped, insightScoped] = await Promise.all([
    appointmentsInRange(`${from} 00:00`, `${to} 00:00`, branchFilter, doctorFilter),
    appointmentsInRange(`${prevFrom} 00:00`, `${from} 00:00`, branchFilter, doctorFilter),
    // Heatmap and insights use the last 30 days regardless of the period filter, for stability.
    appointmentsInRange(`${heatFrom} 00:00`, null, branchFilter, doctorFilter, ["completed", "no_show"]),
    appointmentsInRange(`${heatFrom} 00:00`, `${to} 00:00`, branchFilter, doctorFilter),
  ]);

  const finished = scoped.filter((a) => a.status === "completed" || a.status === "no_show");
  const noShows = finished.filter((a) => a.status === "no_show").length;
  const noShowRate = finished.length ? noShows / finished.length : 0;

  const prevFinished = prevScoped.filter((a) => a.status === "completed" || a.status === "no_show");
  const prevNoShows = prevFinished.filter((a) => a.status === "no_show").length;
  const prevRate = prevFinished.length ? prevNoShows / prevFinished.length : 0;

  // Capacity: slots offered by each doctor across the range.
  const daysInRange: string[] = [];
  for (let i = 0; i < days; i++) daysInRange.push(addDays(from, i));
  let capacity = 0;
  for (const d of doctorsAll) {
    for (const day of daysInRange) {
      capacity += slotsForDay(d.schedule, weekdayOf(day), d.durationMin).length;
    }
  }
  const booked = scoped.filter((a) => a.status !== "cancelled").length;
  const utilization = capacity ? Math.min(1, booked / capacity) : 0;

  const completedScoped = scoped.filter((a) => a.status === "completed" && a.waitMinutes !== null);
  const avgWait = completedScoped.length
    ? completedScoped.reduce((s, a) => s + (a.waitMinutes ?? 0), 0) / completedScoped.length
    : 0;

  const reminded = scoped.filter((a) => a.remindersSent > 0);
  const confirmRate = reminded.length ? reminded.filter((a) => a.confirmed).length / reminded.length : 0;

  const kpis: Kpis = {
    noShowRate,
    noShowRatePrev: prevRate,
    utilization,
    avgWait,
    confirmRate,
    appointmentsCount: scoped.length,
    noShowCount: noShows,
  };

  // Trend over the range.
  const trendMap = new Map<string, { noShow: number; finished: number }>();
  for (const a of finished) {
    const day = a.start.slice(0, 10);
    const entry = trendMap.get(day) ?? { noShow: 0, finished: 0 };
    if (a.status === "no_show") entry.noShow += 1;
    entry.finished += 1;
    trendMap.set(day, entry);
  }
  const trend: TrendPoint[] = daysInRange.map((day) => {
    const entry = trendMap.get(day);
    return {
      date: day,
      label: DAY_NAMES[weekdayOf(day)],
      rate: entry && entry.finished ? entry.noShow / entry.finished : 0,
      count: entry?.finished ?? 0,
    };
  });

  // Day x hour heatmap.
  const heatMap = new Map<string, HeatCell>();
  for (const a of heatScoped) {
    const hour = Number(a.start.slice(11, 13));
    const day = weekdayOf(a.start.slice(0, 10));
    const key = `${day}-${hour}`;
    const cell = heatMap.get(key) ?? { day, hour, rate: 0, count: 0 };
    cell.count += 1;
    if (a.status === "no_show") cell.rate += 1;
    heatMap.set(key, cell);
  }
  const heat = [...heatMap.values()].map((c) => ({ ...c, rate: c.rate / c.count }));

  // Doctor utilization.
  const utilizationByDoctor: DoctorUtil[] = doctorsAll.map((d) => {
    const appts = scoped.filter((a) => a.doctorId === d.id && a.status !== "cancelled");
    let cap = 0;
    for (const day of daysInRange) cap += slotsForDay(d.schedule, weekdayOf(day), d.durationMin).length;
    return {
      doctorId: d.id,
      name: d.name,
      specialty: d.specialty,
      booked: appts.length,
      capacity: cap,
      rate: cap ? appts.length / cap : 0,
      color: d.color,
    };
  });

  return { kpis, trend, heat, doctors: utilizationByDoctor, insights: buildInsights(insightScoped) };
}

function buildInsights(appts: Appointment[]): Insight[] {
  const insights: Insight[] = [];
  const finished = appts.filter((a) => a.status === "completed" || a.status === "no_show");

  // 1. Worst hour of day.
  const byHour = new Map<number, { noShow: number; total: number }>();
  for (const a of finished) {
    const hour = Number(a.start.slice(11, 13));
    const e = byHour.get(hour) ?? { noShow: 0, total: 0 };
    e.total += 1;
    if (a.status === "no_show") e.noShow += 1;
    byHour.set(hour, e);
  }
  const worstHour = [...byHour.entries()]
    .filter(([, v]) => v.total >= 4)
    .sort((a, b) => b[1].noShow / b[1].total - a[1].noShow / a[1].total)[0];
  if (worstHour) {
    const rate = Math.round((worstHour[1].noShow / worstHour[1].total) * 100);
    insights.push({
      id: "hour",
      title: `مواعيد ${worstHour[0]}:00 هي الأكثر غيابًا`,
      body: `سجّلت مواعيد هذا التوقيت نسبة غياب ${rate}% من أصل ${worstHour[1].total} مواعيد مكتملة خلال آخر 30 يومًا.`,
      action: "أضف تذكيرًا إضافيًا لهذا التوقيت أو قلّل مدى الحجز المسبق له.",
      tone: "warning",
      metric: `${rate}%`,
    });
  }

  // 2. Lead time effect.
  const longLead = finished.filter((a) => a.leadDays >= 21);
  const shortLead = finished.filter((a) => a.leadDays <= 7);
  if (longLead.length >= 4 && shortLead.length >= 4) {
    const longRate = longLead.filter((a) => a.status === "no_show").length / longLead.length;
    const shortRate = shortLead.filter((a) => a.status === "no_show").length / shortLead.length;
    const diff = Math.round((longRate - shortRate) * 100);
    if (diff >= 4) {
      insights.push({
        id: "lead",
        title: "الحجز المسبق الطويل يرفع الغياب",
        body: `المرضى الذين حجزوا قبل 3 أسابيع أو أكثر غابوا بنسبة ${Math.round(longRate * 100)}% مقابل ${Math.round(shortRate * 100)}% لمن حجزوا خلال أسبوع (${diff} نقطة مئوية فرقًا).`,
        action: "أرسل تذكيرًا عند الحجز وآخر قبل الموعد بأسبوع.",
        tone: "warning",
        metric: `+${diff}`,
      });
    }
  }

  // 3. Channel confirmation comparison.
  const reminded = appts.filter((a) => a.remindersSent > 0);
  const wa = reminded.filter((a) => a.channel === "whatsapp");
  const sms = reminded.filter((a) => a.channel === "sms");
  if (wa.length >= 5 && sms.length >= 3) {
    const waRate = wa.filter((a) => a.confirmed).length / wa.length;
    const smsRate = sms.filter((a) => a.confirmed).length / sms.length;
    if (waRate > smsRate) {
      insights.push({
        id: "channel",
        title: "واتساب يتفوق على الرسائل النصية",
        body: `نسبة تأكيد المواعيد عبر واتساب ${Math.round(waRate * 100)}% مقابل ${Math.round(smsRate * 100)}% عبر SMS.`,
        action: "وجّه تذكيرات المساء عبر واتساب مع رابط تأكيد بنقرة.",
        tone: "positive",
        metric: `${Math.round((waRate - smsRate) * 100)}+`,
      });
    }
  }

  if (insights.length < 3) {
    insights.push({
      id: "baseline",
      title: "ابدأ بتفعيل مركز المخاطر",
      body: "راجع المواعيد عالية الخطورة يوميًا ونفّذ الإجراء المقترح، ثم قارن نسبة الغياب قبل وبعد التفعيل.",
      action: "افتح مركز المخاطر وابدأ بمواعيد الغد.",
      tone: "info",
      metric: "→",
    });
  }

  return insights.slice(0, 3);
}

export async function getTodayStats(): Promise<{
  total: number;
  arrived: number;
  noShow: number;
  remaining: number;
  completed: number;
}> {
  const appts = await listAppointments({ date: todayStr() });
  return {
    total: appts.filter((a) => a.status !== "cancelled").length,
    arrived: appts.filter((a) => a.status === "arrived" || a.status === "in_consultation").length,
    noShow: appts.filter((a) => a.status === "no_show").length,
    remaining: appts.filter((a) => a.status === "booked" || a.status === "confirmed").length,
    completed: appts.filter((a) => a.status === "completed").length,
  };
}

export async function getAppointmentsForRiskDay(date?: string): Promise<Appointment[]> {
  const target = date ?? addDays(todayStr(), 1);
  const list = await listAppointments({ date: target, statuses: ["booked", "confirmed"] });
  return list.sort((a, b) => b.riskScore - a.riskScore);
}

export { suggestedAction, bandFor, MODEL_VERSION, maskPhone };
