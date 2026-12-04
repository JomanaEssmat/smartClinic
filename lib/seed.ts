import type { DatabaseSync } from "node:sqlite";
import {
  addDays,
  addMinutes,
  diffDays,
  nowStamp,
  slotsForDay,
  todayStr,
  weekdayOf,
} from "./time";
import { scoreNoShow, MODEL_VERSION } from "./ml";
import { hashPassword } from "./password";
import { all, getSetting, one, run, setSetting } from "./db";
import type { AppointmentStatus, Channel, RiskBand, VisitType } from "./types";

type DB = DatabaseSync;
type Row = Record<string, unknown>;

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

export function seedIfEmpty(db: DB): void {
  const count = one<{ c: number }>(db, "SELECT COUNT(*) AS c FROM users");
  if (!count || count.c === 0) seedStatic(db);

  const today = todayStr();
  const seededDay = getSetting<string>(db, "seeded_day", "");
  if (seededDay !== today) {
    db.exec("DELETE FROM appointments; DELETE FROM waitlist; DELETE FROM reminders;");
    generateAppointments(db, today);
    setSetting(db, "seeded_day", today);
  }
}

function seedStatic(db: DB): void {
  const now = nowStamp();

  run(db, "INSERT INTO branches (id, name, address, phone) VALUES (?, ?, ?, ?)",
    "b1", "فرع المعادي", "9 شارع النصر، المعادي الجديدة، القاهرة", "0227543210");
  run(db, "INSERT INTO branches (id, name, address, phone) VALUES (?, ?, ?, ?)",
    "b2", "فرع مدينة نصر", "12 عباس العقاد، مدينة نصر، القاهرة", "0226321987");

  const users = [
    { id: "u1", name: "أدهم سليم", email: "admin@smartclinic.ai", role: "admin", doctor: null, branch: "b1", color: "#0F766E" },
    { id: "u2", name: "هالة عبد العزيز", email: "manager@smartclinic.ai", role: "manager", doctor: null, branch: "b1", color: "#1D4ED8" },
    { id: "u3", name: "منى تامر", email: "reception@smartclinic.ai", role: "reception", doctor: null, branch: "b1", color: "#B45309" },
    { id: "u4", name: "د. خالد عبد الرحمن", email: "doctor@smartclinic.ai", role: "doctor", doctor: "d1", branch: "b1", color: "#0F766E" },
  ];
  const hash = hashPassword("demo1234");
  const insertUser = db.prepare(
    "INSERT INTO users (id, name, email, password_hash, role, doctor_id, branch_id, avatar_color) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  );
  for (const u of users) {
    insertUser.run(u.id, u.name, u.email, hash, u.role, u.doctor, u.branch, u.color);
  }

  const insertDoctor = db.prepare(
    "INSERT INTO doctors (id, name, specialty, room, branch_id, duration_min, color, max_per_day, schedule) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  for (const d of DOCTORS) {
    insertDoctor.run(d.id, d.name, d.specialty, d.room, d.branch, d.duration, d.color, d.maxPerDay, JSON.stringify(d.schedule));
  }

  const insertPatient = db.prepare(
    `INSERT INTO patients (id, name, phone, national_id, birth_year, gender, channel_pref, consent_contact, consent_analysis, notes, no_show_rate, total_visits, last_visit, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, ?)`
  );

  PATIENTS.forEach((p, i) => {
    const rand = mulberry32(hashSeed(`patient-${i}`));
    const phone = `01${pick(rand, ["0", "1", "2", "5"])}${String(10000000 + Math.floor(rand() * 89999999)).slice(0, 8)}`;
    const nationalId = `${String(p.birthYear).slice(2)}${String(101 + Math.floor(rand() * 898)).padStart(3, "0")}${String(1001 + Math.floor(rand() * 8998))}${String(10 + Math.floor(rand() * 89))}`;
    insertPatient.run(
      `p${i + 1}`,
      p.name,
      phone,
      nationalId,
      p.birthYear,
      p.gender,
      pick(rand, ["whatsapp", "whatsapp", "whatsapp", "sms", "call"]),
      rand() > 0.08 ? 1 : 0,
      rand() > 0.15 ? 1 : 0,
      rand() > 0.8 ? pick(rand, NOTES_POOL) : "",
      addDays(todayStr(), -Math.floor(rand() * 400) - 10)
    );
  });

  const templates = {
    whatsapp_reminder:
      "مرحباً {patient}، معك عيادة النيل. تذكير بموعدك مع {doctor} يوم {date} الساعة {time} في {branch}. أرسل «تأكيد» لتأكيد الموعد أو «إلغاء» لإلغائه.",
    sms_reminder:
      "عيادة النيل: تذكير بموعدك مع {doctor} يوم {date} الساعة {time}. للحجز أو التعديل اتصل 0227543210.",
    whatsapp_confirm: "تم تأكيد موعدك مع {doctor} يوم {date} الساعة {time}. نتمنى لك دوام الصحة والعافية.",
    whatsapp_reschedule: "تم إعادة جدولة موعدك مع {doctor} إلى يوم {date} الساعة {time}.",
    high_risk_call: "مكالمة تأكيد للموعد يوم {date} الساعة {time} مع {doctor} — أولوية عالية.",
  };
  setSetting(db, "templates", templates);
  setSetting(db, "thresholds", { medium: 40, high: 65 });
  setSetting(db, "clinic", { name: "عيادة النيل", product: "سمارت كلينيك" });

  const audit = db.prepare(
    "INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, entity, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const auditEntries: [string, string, string, string, string][] = [
    ["تسجيل دخول", "auth", "u3", "دخول ناجح من جهاز الاستقبال", "u3"],
    ["عرض ملف مريض", "patient", "p3", "عرض بيانات محمد عبد العزيز", "u3"],
    ["تعديل موعد", "appointment", "seed", "إعادة جدولة موعد إلى اليوم التالي", "u3"],
    ["إرسال تذكير", "reminder", "seed", "تذكير واتساب لموعد غدًا", "u3"],
    ["تسجيل دخول", "auth", "u2", "دخول لوحة المدير", "u2"],
    ["إعداد النظام", "settings", "thresholds", "تحديث عتبة الخطورة المرتفعة إلى 65", "u2"],
  ];
  auditEntries.forEach(([action, entity, entityId, details, actorId], idx) => {
    const minsAgo = 18 + idx * 23;
    audit.run(`lg${idx + 1}`, actorId, actorId === "u2" ? "هالة عبد العزيز" : "منى تامر", actorId === "u2" ? "manager" : "reception", action, entity, entityId, details, addMinutes(now, -minsAgo));
  });
}

function generateAppointments(db: DB, today: string): void {
  const rand = mulberry32(hashSeed(`appointments-${today}`));
  const now = nowStamp();
  // Demo board: if the clinic day is nearly over, keep today's board populated
  // by treating 10:00 as "now" for status assignment. This only affects demo data.
  const statusNow =
    Number(now.split(" ")[1].split(":")[0]) >= 14 ? `${today} 12:30` : now;

  const patientRows = all<Row>(db, "SELECT * FROM patients");
  const doctorRows = all<Row>(db, "SELECT * FROM doctors");

  type DoctorInfo = {
    id: string;
    duration: number;
    schedule: Record<string, { start: string; end: string }>;
    branch: string;
  };
  const doctors: DoctorInfo[] = doctorRows.map((d) => ({
    id: d.id as string,
    duration: d.duration_min as number,
    schedule: JSON.parse(d.schedule as string),
    branch: d.branch_id as string,
  }));

  type PatientInfo = {
    id: string;
    name: string;
    phone: string;
    branch: string;
    noShowRate: number;
    totalVisits: number;
    lastVisit: string | null;
    upcomingCount: number;
  };
  const patients: PatientInfo[] = patientRows.map((p) => ({
    id: p.id as string,
    name: p.name as string,
    phone: p.phone as string,
    branch: "b1",
    noShowRate: 0,
    totalVisits: 0,
    lastVisit: null,
    upcomingCount: 0,
  }));

  const insertAppt = db.prepare(
    `INSERT INTO appointments (id, patient_id, doctor_id, branch_id, start_time, end_time, status, visit_type, channel, risk_score, risk_band, risk_factors, model_version, lead_days, reschedules, reminders_sent, confirmed, wait_minutes, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  function insertAppointment(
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
    patientRate: number,
    dayOffsetForScore = 0
  ): void {
    const startHour = Number(start.split(" ")[1].split(":")[0]);
    const weekday = weekdayOf(start.split(" ")[0]);
    const result = scoreNoShow(
      {
        leadDays,
        dayOfWeek: weekday,
        hour: startHour,
        visitType,
        channel,
        reschedules,
        priorNoShowRate: patientRate,
        totalVisits: patient.totalVisits,
        daysSinceLastVisit: patient.lastVisit
          ? diffDays(patient.lastVisit.split(" ")[0], start.split(" ")[0])
          : null,
        doctorNoShowRate: DOCTOR_NO_SHOW_RATE[doctor.id] ?? 0.15,
        confirmed,
        remindersSent,
      },
      { medium: 40, high: 65 }
    );
    const band: RiskBand = result.band;
    insertAppt.run(
      id,
      patient.id,
      doctor.id,
      doctor.branch,
      start,
      end,
      status,
      visitType,
      channel,
      result.score,
      band,
      JSON.stringify(result.factors),
      MODEL_VERSION,
      leadDays,
      reschedules,
      remindersSent,
      confirmed ? 1 : 0,
      waitMinutes,
      notes,
      addMinutes(start, -leadDays * 1440)
    );
  }

  // ---------- 1. Past visits: build each patient's attendance history ----------
  patients.forEach((patient, pi) => {
    const prand = mulberry32(hashSeed(`history-${pi}`));
    const totalVisits = Math.floor(prand() * 13) + 4; // 4..16
    const noShowRate = prand() < 0.45 ? prand() * 0.12 : prand() < 0.8 ? 0.12 + prand() * 0.18 : 0.3 + prand() * 0.2;
    const noShows = Math.min(totalVisits - 1, Math.round(totalVisits * noShowRate));
    const completed = totalVisits - noShows;
    const cancelled = Math.floor(prand() * 3);

    patient.totalVisits = totalVisits;
    patient.noShowRate = noShows / totalVisits;

    let seq = 0;
    const usedDays = new Set<string>();

    const makeVisit = (status: AppointmentStatus, daysAgo: number) => {
      const date = addDays(today, -daysAgo);
      const weekday = weekdayOf(date);
      const doctor = pick(prand, doctors);
      const slots = slotsForDay(doctor.schedule, weekday, doctor.duration);
      if (!slots.length) return;
      const time = pick(prand, slots);
      const start = `${date} ${time}`;
      const end = addMinutes(start, doctor.duration);
      const confirmed = status !== "cancelled" && prand() < 0.6;
      const visitType: VisitType = prand() < 0.3 ? "first" : "followup";
      const channel = pick(prand, ["whatsapp", "whatsapp", "online", "call", "sms"] as Channel[]);
      insertAppointment(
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
        patient.noShowRate,
        -1
      );
      if (status !== "cancelled") {
        if (!patient.lastVisit || start > patient.lastVisit) patient.lastVisit = start;
      }
    };

    for (let i = 0; i < completed; i++) {
      makeVisit("completed", Math.floor(prand() * 12) + 1);
    }
    for (let i = 0; i < noShows; i++) {
      makeVisit("no_show", Math.floor(prand() * 12) + 1);
    }
    for (let i = 0; i < cancelled; i++) {
      makeVisit("cancelled", Math.floor(prand() * 12) + 1);
    }
  });

  // Persist attendance stats on the patient record.
  const updatePatient = db.prepare(
    "UPDATE patients SET no_show_rate = ?, total_visits = ?, last_visit = ? WHERE id = ?"
  );
  for (const p of patients) {
    updatePatient.run(p.noShowRate, p.totalVisits, p.lastVisit, p.id);
  }

  const patientById = new Map(patients.map((p) => [p.id, p]));
  const highRiskPool = [...patients].sort((a, b) => b.noShowRate - a.noShowRate).slice(0, 12);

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
        let pool = riskyPick ? highRiskPool : patients;
        const available = pool.filter((p) => !usedPatients.has(p.id));
        if (!available.length) continue;
        const patient = pick(rand, available);
        usedPatients.add(patient.id);

        if (riskyPick) {
          status = "booked";
          confirmed = false;
        }

        const visitType: VisitType = rand() < (riskyPick ? 0.6 : 0.3) ? "first" : "followup";
        const channel = riskyPick
          ? (rand() < 0.55 ? "sms" : "call")
          : (weighted(rand, [
              ["whatsapp", 42],
              ["online", 20],
              ["call", 15],
              ["sms", 13],
              ["walkin", 10],
            ]) as Channel);
        const leadDays = riskyPick
          ? 21 + Math.floor(rand() * 8)
          : dayOffset + Math.floor(rand() * 18);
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

        insertAppointment(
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
          patientById.get(patient.id)?.noShowRate ?? 0,
          dayOffset
        );
      }
    }
  }

  // Guarantee a couple of visible no-shows on today's board for the demo.
  const noShowToday = one<{ c: number }>(
    db,
    "SELECT COUNT(*) AS c FROM appointments WHERE status = 'no_show' AND start_time LIKE ?",
    `${today}%`
  );
  if ((noShowToday?.c ?? 0) < 2) {
    const candidates = all<{ id: string }>(
      db,
      "SELECT id FROM appointments WHERE status = 'completed' AND start_time LIKE ? ORDER BY risk_score DESC LIMIT 2",
      `${today}%`
    );
    for (const c of candidates) {
      run(db, "UPDATE appointments SET status = 'no_show', confirmed = 0 WHERE id = ?", c.id);
    }
  }

  // ---------- 3. Waitlist ----------
  const waitlistInsert = db.prepare(
    "INSERT INTO waitlist (id, patient_id, doctor_id, preferred_date, preferred_time, status, created_at) VALUES (?, ?, ?, ?, ?, 'waiting', ?)"
  );
  const waitPrefs: [number, string][] = [
    [0, "12:00"],
    [1, "10:00"],
    [1, "16:00"],
    [2, "11:00"],
    [0, "15:00"],
    [3, "12:00"],
  ];
  waitPrefs.forEach(([offset, time], i) => {
    const patient = patients[(i * 7 + 3) % patients.length];
    const doctor = doctors[i % doctors.length];
    waitlistInsert.run(`w${i + 1}`, patient.id, doctor.id, addDays(today, offset), time, now);
  });
}
