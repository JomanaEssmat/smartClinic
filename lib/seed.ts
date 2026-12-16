/**
 * Synthetic demo data. Every patient, doctor and appointment here is generated.
 *
 * - seedDatabase(): wipes every table and loads a full demo (npm run db:seed).
 * - seedIfEmpty(): loads the demo only into an empty database (local PGlite).
 * - refreshDemoIfStale(): DEMO_MODE only. Regenerates the appointments once per
 *   clinic day so the public demo always shows a realistic "today".
 *
 * This module receives its database connection as a parameter and never
 * imports ./db, so the connection module can load it without a cycle.
 */
import { eq, sql, type SQL } from "drizzle-orm";
import type { Conn, Database } from "./db";
import {
  appointments,
  auditLogs,
  branches,
  doctors as doctorsTable,
  patients as patientsTable,
  reminders,
  settings,
  users,
  waitlist,
} from "./db/schema";
import { addDays, addMinutes, diffDays, nowStamp, slotsForDay, todayStr, weekdayOf } from "./time";
import { scoreNoShow, MODEL_VERSION, DEFAULT_THRESHOLDS } from "./ml";
import { hashPassword } from "./password";
import { ACTIVE_STATUSES } from "./rules";
import type { AppointmentStatus, Channel, Role, VisitType, WeeklySchedule } from "./types";

interface PatientSeed {
  name: string;
  gender: "male" | "female";
  birthYear: number;
}

const PATIENTS: PatientSeed[] = [
  { name: "أحمد محمود سليم", gender: "male", birthYear: 1978 },
  { name: "فاطمة السيد نور", gender: "female", birthYear: 1985 },
  { name: "محمد عبد العزيز", gender: "male", birthYear: 1969 },
  { name: "نورا خالد مصطفى", gender: "female", birthYear: 1992 },
  { name: "يوسف إبراهيم حسن", gender: "male", birthYear: 1981 },
  { name: "سارة أحمد فؤاد", gender: "female", birthYear: 1996 },
  { name: "كريم مصطفى عبد الله", gender: "male", birthYear: 1988 },
  { name: "هدير عبد الرحمن", gender: "female", birthYear: 1990 },
  { name: "محمود شعبان عاشور", gender: "male", birthYear: 1972 },
  { name: "أميرة فؤاد السباعي", gender: "female", birthYear: 1983 },
  { name: "عبد الرحمن جمال الدين", gender: "male", birthYear: 1994 },
  { name: "رنا السباعي حسن", gender: "female", birthYear: 1987 },
  { name: "حسام الدين عادل", gender: "male", birthYear: 1975 },
  { name: "مريم فتحي إبراهيم", gender: "female", birthYear: 1999 },
  { name: "طارق نور الدين", gender: "male", birthYear: 1966 },
  { name: "شيماء حسين عبد الغني", gender: "female", birthYear: 1989 },
  { name: "خالد يوسف عبد الحميد", gender: "male", birthYear: 1979 },
  { name: "دينا صلاح منصور", gender: "female", birthYear: 1991 },
  { name: "أشرف رمضان البنا", gender: "male", birthYear: 1984 },
  { name: "ياسمين عبد الغني", gender: "female", birthYear: 1995 },
  { name: "مصطفى كامل شعراوي", gender: "male", birthYear: 1971 },
  { name: "إيمان شوقي عاشور", gender: "female", birthYear: 1986 },
  { name: "عمرو فتحي البنا", gender: "male", birthYear: 1993 },
  { name: "غادة منصور لطفي", gender: "female", birthYear: 1980 },
  { name: "سامح عاطف زكي", gender: "male", birthYear: 1974 },
  { name: "سلمى حسن عبد الكريم", gender: "female", birthYear: 1998 },
  { name: "أيمن عبد الحميد", gender: "male", birthYear: 1982 },
  { name: "نجلاء فكري متولي", gender: "female", birthYear: 1977 },
  { name: "هشام سعيد عبد الرحيم", gender: "male", birthYear: 1968 },
  { name: "ريم عادل شوقي", gender: "female", birthYear: 2000 },
  { name: "باسل ناصر شعبان", gender: "male", birthYear: 1990 },
  { name: "ليلى عبد الكريم", gender: "female", birthYear: 1973 },
  { name: "تامر محفوظ حسن", gender: "male", birthYear: 1985 },
  { name: "إنجي متولي صلاح", gender: "female", birthYear: 1997 },
  { name: "صبري عاشور فاروق", gender: "male", birthYear: 1965 },
  { name: "ندى البنا جمال", gender: "female", birthYear: 1994 },
  { name: "شريف زكي عبد العزيز", gender: "male", birthYear: 1976 },
  { name: "أمل فاروق السيد", gender: "female", birthYear: 1988 },
  { name: "حسني عبد الرحيم", gender: "male", birthYear: 1963 },
  { name: "سهير لطفي إبراهيم", gender: "female", birthYear: 1970 },
  { name: "مايكل فايز عادل", gender: "male", birthYear: 1991 },
  { name: "هبة الله سامي", gender: "female", birthYear: 1996 },
];

const DOCTORS = [
  {
    id: "d1",
    name: "د. خالد عبد الرحمن",
    specialty: "طب القلب",
    room: "غرفة 101",
    branch: "b1",
    duration: 20,
    color: "#0F766E",
    maxPerDay: 28,
    schedule: { 0: { start: "10:00", end: "14:00" }, 1: { start: "10:00", end: "14:00" }, 2: { start: "10:00", end: "14:00" }, 3: { start: "10:00", end: "14:00" }, 4: { start: "10:00", end: "14:00" }, 5: { start: "12:00", end: "15:00" }, 6: { start: "10:00", end: "14:00" } },
  },
  {
    id: "d2",
    name: "د. سارة الجندي",
    specialty: "الجلدية",
    room: "غرفة 102",
    branch: "b1",
    duration: 15,
    color: "#2563EB",
    maxPerDay: 30,
    schedule: { 0: { start: "12:00", end: "17:00" }, 1: { start: "12:00", end: "17:00" }, 2: { start: "12:00", end: "17:00" }, 3: { start: "12:00", end: "17:00" }, 4: { start: "12:00", end: "17:00" }, 5: { start: "12:00", end: "16:00" }, 6: { start: "12:00", end: "17:00" } },
  },
  {
    id: "d3",
    name: "د. أحمد فوزي",
    specialty: "الأنف والأذن",
    room: "غرفة 103",
    branch: "b1",
    duration: 15,
    color: "#7C3AED",
    maxPerDay: 30,
    schedule: { 0: { start: "09:00", end: "13:00" }, 1: { start: "09:00", end: "13:00" }, 2: { start: "09:00", end: "13:00" }, 3: { start: "09:00", end: "13:00" }, 4: { start: "09:00", end: "13:00" }, 5: { start: "12:00", end: "15:00" }, 6: { start: "09:00", end: "13:00" } },
  },
  {
    id: "d4",
    name: "د. منى الشاذلي",
    specialty: "الأسنان",
    room: "غرفة 104",
    branch: "b2",
    duration: 30,
    color: "#D97706",
    maxPerDay: 20,
    schedule: { 0: { start: "14:00", end: "19:00" }, 1: { start: "14:00", end: "19:00" }, 2: { start: "14:00", end: "19:00" }, 3: { start: "14:00", end: "19:00" }, 4: { start: "14:00", end: "19:00" }, 5: { start: "12:00", end: "16:00" }, 6: { start: "14:00", end: "19:00" } },
  },
  {
    id: "d5",
    name: "د. عمر حسن",
    specialty: "العظام",
    room: "غرفة 105",
    branch: "b2",
    duration: 20,
    color: "#DB2777",
    maxPerDay: 26,
    schedule: { 0: { start: "11:00", end: "16:00" }, 1: { start: "11:00", end: "16:00" }, 2: { start: "11:00", end: "16:00" }, 3: { start: "11:00", end: "16:00" }, 4: { start: "11:00", end: "16:00" }, 5: { start: "12:00", end: "15:00" }, 6: { start: "11:00", end: "16:00" } },
  },
  {
    id: "d6",
    name: "د. هالة مصطفى",
    specialty: "الباطنة",
    room: "غرفة 106",
    branch: "b2",
    duration: 15,
    color: "#0891B2",
    maxPerDay: 30,
    schedule: { 0: { start: "10:00", end: "15:00" }, 1: { start: "10:00", end: "15:00" }, 2: { start: "10:00", end: "15:00" }, 3: { start: "10:00", end: "15:00" }, 4: { start: "10:00", end: "15:00" }, 5: { start: "12:00", end: "16:00" }, 6: { start: "10:00", end: "15:00" } },
  },
];

const DOCTOR_NO_SHOW_RATE: Record<string, number> = {
  d1: 0.14,
  d2: 0.11,
  d3: 0.18,
  d4: 0.16,
  d5: 0.22,
  d6: 0.13,
};

const NOTES_POOL = [
  "يفضل الموعد المسائي",
  "يحتاج تقرير طبي للمتابعة",
  "متابعة بعد العملية",
  "يراجع مع الأشعة السابقة",
  "قادم من محافظة أخرى",
  "يفضل التواصل عبر واتساب فقط",
];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick<T>(rand: () => number, arr: T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

function weighted(rand: () => number, options: [string, number][]): string {
  const total = options.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [value, weight] of options) {
    r -= weight;
    if (r <= 0) return value;
  }
  return options[options.length - 1][0];
}

const USERS: { id: string; name: string; email: string; role: Role; doctor: string | null; branch: string; color: string }[] = [
  { id: "u1", name: "أدهم سليم", email: "admin@smartclinic.ai", role: "admin", doctor: null, branch: "b1", color: "#0F766E" },
  { id: "u2", name: "هالة عبد العزيز", email: "manager@smartclinic.ai", role: "manager", doctor: null, branch: "b1", color: "#1D4ED8" },
  { id: "u3", name: "منى تامر", email: "reception@smartclinic.ai", role: "reception", doctor: null, branch: "b1", color: "#B45309" },
  { id: "u4", name: "د. خالد عبد الرحمن", email: "doctor@smartclinic.ai", role: "doctor", doctor: "d1", branch: "b1", color: "#0F766E" },
];

/** Arbitrary key for the advisory lock that serialises demo regeneration. */
const DEMO_LOCK_KEY = 7461001;

/** Clinic-local "YYYY-MM-DD HH:MM" -> timestamptz. */
const cairo = (stamp: string) => sql`(${stamp}::timestamp AT TIME ZONE 'Africa/Cairo')`;

async function putSetting(db: Conn, key: string, value: unknown): Promise<void> {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

async function insertInChunks<T>(rows: T[], size: number, insert: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

// ---------------- Entry points ----------------

/** Wipes every table and loads a complete demo dataset, in one transaction. */
export async function seedDatabase(db: Database, today = todayStr()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`TRUNCATE appointment_links, sessions, login_attempts, reminders, waitlist, appointments, audit_logs, patients, users, doctors, branches, settings`
    );
    await seedStatic(tx);
    await generateAppointments(tx, today);
    await putSetting(tx, "seeded_day", today);
  });
}

/** Loads the demo into an empty database. Returns false (and changes nothing) if any user exists. */
export async function seedIfEmpty(db: Database): Promise<boolean> {
  const [row] = await db.select({ c: sql<number>`count(*)::int` }).from(users);
  if (Number(row?.c ?? 0) > 0) return false;
  await seedDatabase(db);
  return true;
}

/** DEMO_MODE only: regenerate the synthetic appointments if they were made on another day. */
export async function refreshDemoIfStale(db: Database, today = todayStr()): Promise<void> {
  await db.transaction(async (tx) => {
    // Several server instances can wake up at once: the lock lets only one regenerate.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${DEMO_LOCK_KEY})`);
    const [count] = await tx.select({ c: sql<number>`count(*)::int` }).from(users);
    if (Number(count?.c ?? 0) === 0) await seedStatic(tx);
    const [day] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, "seeded_day"));
    if (day?.value === today) return;
    await tx.delete(reminders);
    await tx.delete(waitlist);
    await tx.delete(appointments);
    await generateAppointments(tx, today);
    await putSetting(tx, "seeded_day", today);
  });
}

// ---------------- Static data ----------------

async function seedStatic(db: Conn): Promise<void> {
  const now = nowStamp();

  await db.insert(branches).values([
    { id: "b1", name: "فرع المعادي", address: "9 شارع النصر، المعادي الجديدة، القاهرة", phone: "0227543210" },
    { id: "b2", name: "فرع مدينة نصر", address: "12 عباس العقاد، مدينة نصر، القاهرة", phone: "0226321987" },
  ]);

  await db.insert(doctorsTable).values(
    DOCTORS.map((d) => ({
      id: d.id,
      name: d.name,
      specialty: d.specialty,
      room: d.room,
      branchId: d.branch,
      durationMin: d.duration,
      color: d.color,
      maxPerDay: d.maxPerDay,
      schedule: d.schedule as WeeklySchedule,
    }))
  );

  const hash = await hashPassword("demo1234");
  await db.insert(users).values(
    USERS.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      passwordHash: hash,
      role: u.role,
      doctorId: u.doctor,
      branchId: u.branch,
      avatarColor: u.color,
    }))
  );

  await db.insert(patientsTable).values(
    PATIENTS.map((p, i) => {
      const rand = mulberry32(hashSeed(`patient-${i}`));
      const phone = `01${pick(rand, ["0", "1", "2", "5"])}${String(10000000 + Math.floor(rand() * 89999999)).slice(0, 8)}`;
      const nationalId = `${String(p.birthYear).slice(2)}${String(101 + Math.floor(rand() * 898)).padStart(3, "0")}${String(1001 + Math.floor(rand() * 8998))}${String(10 + Math.floor(rand() * 89))}`;
      return {
        id: `p${i + 1}`,
        name: p.name,
        phone,
        nationalId,
        birthYear: p.birthYear,
        gender: p.gender,
        channelPref: pick(rand, ["whatsapp", "whatsapp", "whatsapp", "sms", "call"] as Channel[]),
        consentContact: rand() > 0.08,
        consentAnalysis: rand() > 0.15,
        notes: rand() > 0.8 ? pick(rand, NOTES_POOL) : "",
        createdAt: cairo(`${addDays(todayStr(), -Math.floor(rand() * 400) - 10)} 09:00`),
      };
    })
  );

  await putSetting(db, "templates", {
    whatsapp_reminder:
      "مرحباً {patient}، معك عيادة النيل. تذكير بموعدك مع {doctor} يوم {date} الساعة {time} في {branch}.\nلتأكيد الموعد أو إلغائه بضغطة واحدة: {link}",
    sms_reminder: "عيادة النيل: تذكير بموعدك مع {doctor} يوم {date} الساعة {time}. للتأكيد أو الإلغاء: {link}",
    whatsapp_confirm: "تم تأكيد موعدك مع {doctor} يوم {date} الساعة {time}. نتمنى لك دوام الصحة والعافية.",
    whatsapp_reschedule: "تم إعادة جدولة موعدك مع {doctor} إلى يوم {date} الساعة {time}.",
    high_risk_call: "مكالمة تأكيد للموعد يوم {date} الساعة {time} مع {doctor} — أولوية عالية.",
  });
  await putSetting(db, "thresholds", DEFAULT_THRESHOLDS);
  await putSetting(db, "clinic", { name: "عيادة النيل", product: "سمارت كلينيك" });

  const auditEntries: [string, string, string, string, "u2" | "u3"][] = [
    ["تسجيل دخول", "auth", "u3", "دخول ناجح من جهاز الاستقبال", "u3"],
    ["عرض ملف مريض", "patient", "p3", "عرض بيانات محمد عبد العزيز", "u3"],
    ["تعديل موعد", "appointment", "seed", "إعادة جدولة موعد إلى اليوم التالي", "u3"],
    ["إرسال تذكير", "reminder", "seed", "تذكير واتساب لموعد غدًا", "u3"],
    ["تسجيل دخول", "auth", "u2", "دخول لوحة المدير", "u2"],
    ["إعداد النظام", "settings", "thresholds", "تحديث عتبة الخطورة المرتفعة إلى 65", "u2"],
  ];
  await db.insert(auditLogs).values(
    auditEntries.map(([action, entity, entityId, details, actorId], idx) => ({
      actorId,
      actorName: actorId === "u2" ? "هالة عبد العزيز" : "منى تامر",
      actorRole: (actorId === "u2" ? "manager" : "reception") as Role,
      action,
      entity,
      entityId,
      details,
      createdAt: cairo(addMinutes(now, -(18 + idx * 23))),
    }))
  );
}

// ---------------- Appointments ----------------

type NewAppointment = Omit<typeof appointments.$inferInsert, "createdAt"> & {
  createdAt: SQL;
  status: AppointmentStatus;
  riskScore: number;
};

async function generateAppointments(db: Conn, today: string): Promise<void> {
  const rand = mulberry32(hashSeed(`appointments-${today}`));
  const now = nowStamp();
  // Demo board: if the clinic day is nearly over, keep today's board populated
  // by treating 12:30 as "now" for status assignment. This only affects demo data.
  const statusNow = Number(now.slice(11, 13)) >= 14 ? `${today} 12:30` : now;

  const doctorRows = await db
    .select({
      id: doctorsTable.id,
      duration: doctorsTable.durationMin,
      schedule: doctorsTable.schedule,
      branch: doctorsTable.branchId,
    })
    .from(doctorsTable)
    .orderBy(doctorsTable.id);
  const patientRows = await db.select({ id: patientsTable.id }).from(patientsTable).orderBy(patientsTable.id);

  type DoctorInfo = (typeof doctorRows)[number];
  type PatientInfo = { id: string; noShowRate: number; totalVisits: number; lastVisit: string | null };
  const doctors: DoctorInfo[] = doctorRows;
  const patients: PatientInfo[] = patientRows.map((p) => ({ id: p.id, noShowRate: 0, totalVisits: 0, lastVisit: null }));
  if (!doctors.length || !patients.length) return;

  const rows: NewAppointment[] = [];

  function addAppointment(
    id: string,
    patient: PatientInfo,
    doctor: DoctorInfo,
    start: string,
    end: string,
    status: AppointmentStatus,
    visitType: VisitType,
    channel: Channel,
    leadDays: number,
    reschedules: number,
    remindersSent: number,
    confirmed: boolean,
    waitMinutes: number | null,
    notes: string,
    patientRate: number
  ): void {
    const result = scoreNoShow(
      {
        leadDays,
        dayOfWeek: weekdayOf(start.slice(0, 10)),
        hour: Number(start.slice(11, 13)),
        visitType,
        channel,
        reschedules,
        priorNoShowRate: patientRate,
        totalVisits: patient.totalVisits,
        daysSinceLastVisit: patient.lastVisit ? diffDays(patient.lastVisit.slice(0, 10), start.slice(0, 10)) : null,
        doctorNoShowRate: DOCTOR_NO_SHOW_RATE[doctor.id] ?? 0.15,
        confirmed,
        remindersSent,
      },
      DEFAULT_THRESHOLDS
    );
    rows.push({
      id,
      patientId: patient.id,
      doctorId: doctor.id,
      branchId: doctor.branch,
      startAt: start,
      endAt: end,
      status,
      visitType,
      channel,
      riskScore: result.score,
      riskBand: result.band,
      riskFactors: result.factors,
      modelVersion: MODEL_VERSION,
      leadDays,
      reschedules,
      remindersSent,
      confirmed,
      waitMinutes,
      notes,
      createdAt: cairo(addMinutes(start, -leadDays * 1440)),
    });
  }

  // ---------- 1. Past visits: build each patient's attendance history ----------
  patients.forEach((patient, pi) => {
    const prand = mulberry32(hashSeed(`history-${pi}`));
    const totalVisits = Math.floor(prand() * 13) + 4; // 4..16
    const noShowRate =
      prand() < 0.45 ? prand() * 0.12 : prand() < 0.8 ? 0.12 + prand() * 0.18 : 0.3 + prand() * 0.2;
    const noShows = Math.min(totalVisits - 1, Math.round(totalVisits * noShowRate));
    const completed = totalVisits - noShows;
    const cancelled = Math.floor(prand() * 3);

    patient.totalVisits = totalVisits;
    patient.noShowRate = noShows / totalVisits;

    let seq = 0;
    const makeVisit = (status: AppointmentStatus, daysAgo: number) => {
      const date = addDays(today, -daysAgo);
      const doctor = pick(prand, doctors);
      const slots = slotsForDay(doctor.schedule, weekdayOf(date), doctor.duration);
      if (!slots.length) return;
      const start = `${date} ${pick(prand, slots)}`;
      const end = addMinutes(start, doctor.duration);
      const confirmed = status !== "cancelled" && prand() < 0.6;
      const visitType: VisitType = prand() < 0.3 ? "first" : "followup";
      const channel = pick(prand, ["whatsapp", "whatsapp", "online", "call", "sms"] as Channel[]);
      addAppointment(
        `ap_${pi}_${seq++}`,
        patient,
        doctor,
        start,
        end,
        status,
        visitType,
        channel,
        Math.floor(prand() * 20) + 1,
        prand() < 0.15 ? 1 : 0,
        confirmed ? 1 : 0,
        confirmed,
        status === "completed" ? Math.floor(prand() * 26) + 3 : null,
        "",
        patient.noShowRate
      );
      if (status !== "cancelled" && (!patient.lastVisit || start > patient.lastVisit)) patient.lastVisit = start;
    };

    for (let i = 0; i < completed; i++) makeVisit("completed", Math.floor(prand() * 12) + 1);
    for (let i = 0; i < noShows; i++) makeVisit("no_show", Math.floor(prand() * 12) + 1);
    for (let i = 0; i < cancelled; i++) makeVisit("cancelled", Math.floor(prand() * 12) + 1);
  });

  const highRiskPool = [...patients].sort((a, b) => b.noShowRate - a.noShowRate).slice(0, 12);

  // Active appointments per patient, so a patient is never booked twice at the same
  // time (the database would reject it: appointments_no_patient_overlap).
  const activeSlots = new Map<string, { start: string; end: string }[]>();
  const isFree = (patientId: string, start: string, end: string) =>
    !(activeSlots.get(patientId) ?? []).some((s) => s.start < end && s.end > start);

  // ---------- 2. Upcoming appointments (today + 9 days) ----------
  let upcomingSeq = 0;
  for (let dayOffset = 0; dayOffset < 10; dayOffset++) {
    const date = addDays(today, dayOffset);
    const weekday = weekdayOf(date);

    for (const doctor of doctors) {
      const slots = slotsForDay(doctor.schedule, weekday, doctor.duration);
      if (!slots.length) continue;
      const fill = dayOffset === 0 ? 0.8 : 0.42;

      const usedPatients = new Set<string>();
      for (const slot of slots) {
        if (rand() > fill) continue;

        const start = `${date} ${slot}`;
        const end = addMinutes(start, doctor.duration);

        let status: AppointmentStatus;
        let confirmed: boolean;
        if (dayOffset === 0) {
          if (end <= statusNow) {
            status = weighted(rand, [["completed", 78], ["no_show", 17], ["cancelled", 5]]) as AppointmentStatus;
            confirmed = status === "completed" ? rand() < 0.85 : rand() < 0.3;
          } else if (start <= addMinutes(statusNow, 45)) {
            status = weighted(rand, [["arrived", 30], ["in_consultation", 15], ["confirmed", 35], ["booked", 20]]) as AppointmentStatus;
            confirmed = status !== "booked" ? rand() < 0.9 : false;
          } else {
            status = weighted(rand, [["confirmed", 52], ["booked", 48]]) as AppointmentStatus;
            confirmed = status === "confirmed";
          }
        } else {
          status = weighted(rand, [["confirmed", 45], ["booked", 55]]) as AppointmentStatus;
          confirmed = status === "confirmed";
        }

        // Prefer high-risk patients for some of today's remaining slots.
        const riskyPick = dayOffset === 0 && end > statusNow && rand() < 0.22;
        if (riskyPick) {
          status = "booked";
          confirmed = false;
        }
        const active = ACTIVE_STATUSES.includes(status);
        const pool = riskyPick ? highRiskPool : patients;
        const available = pool.filter((p) => !usedPatients.has(p.id) && (!active || isFree(p.id, start, end)));
        if (!available.length) continue;
        const patient = pick(rand, available);
        usedPatients.add(patient.id);
        if (active) activeSlots.set(patient.id, [...(activeSlots.get(patient.id) ?? []), { start, end }]);

        const visitType: VisitType = rand() < (riskyPick ? 0.6 : 0.3) ? "first" : "followup";
        const channel: Channel = riskyPick
          ? rand() < 0.55
            ? "sms"
            : "call"
          : (weighted(rand, [
              ["whatsapp", 42],
              ["online", 20],
              ["call", 15],
              ["sms", 13],
              ["walkin", 10],
            ]) as Channel);
        const leadDays = riskyPick ? 21 + Math.floor(rand() * 8) : dayOffset + Math.floor(rand() * 18);
        const reschedules = riskyPick ? (rand() < 0.6 ? 1 : 2) : rand() < 0.72 ? 0 : rand() < 0.75 ? 1 : 2;
        const remindersSent = riskyPick
          ? 1
          : dayOffset > 0 || end > statusNow
            ? confirmed
              ? 1 + (rand() < 0.3 ? 1 : 0)
              : rand() < 0.55
                ? 1
                : 0
            : 0;
        const notes = rand() < 0.12 ? pick(rand, NOTES_POOL) : "";

        addAppointment(
          `a_${dayOffset}_${doctor.id}_${upcomingSeq++}`,
          patient,
          doctor,
          start,
          end,
          status,
          visitType,
          channel,
          leadDays,
          reschedules,
          remindersSent,
          confirmed,
          status === "completed" ? Math.floor(rand() * 26) + 3 : null,
          notes,
          patient.noShowRate
        );
      }
    }
  }

  // Guarantee a couple of visible no-shows on today's board for the demo.
  const todays = rows.filter((r) => r.startAt.startsWith(today));
  if (todays.filter((r) => r.status === "no_show").length < 2) {
    todays
      .filter((r) => r.status === "completed")
      .sort((a, b) => b.riskScore - a.riskScore)
      .slice(0, 2)
      .forEach((r) => {
        r.status = "no_show";
        r.confirmed = false;
        r.waitMinutes = null;
      });
  }

  await insertInChunks(rows, 200, (chunk) => db.insert(appointments).values(chunk));

  // ---------- 3. Waitlist ----------
  const waitPrefs: [number, string][] = [
    [0, "12:00"],
    [1, "10:00"],
    [1, "16:00"],
    [2, "11:00"],
    [0, "15:00"],
    [3, "12:00"],
  ];
  const waiting = new Set<string>();
  const waitRows = waitPrefs.flatMap(([offset, time], i) => {
    const patient = patients[(i * 7 + 3) % patients.length];
    if (waiting.has(patient.id)) return [];
    waiting.add(patient.id);
    return [
      {
        id: `w${i + 1}`,
        patientId: patient.id,
        doctorId: doctors[i % doctors.length].id,
        preferredDate: addDays(today, offset),
        preferredTime: time,
        createdAt: cairo(now),
      },
    ];
  });
  if (waitRows.length) await db.insert(waitlist).values(waitRows);
}
