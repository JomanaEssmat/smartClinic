import { getDb, all, one, run } from "./db";
import type {
  Appointment,
  AppointmentStatus,
  Branch,
  Doctor,
  DoctorUtil,
  HeatCell,
  Insight,
  Kpis,
  Patient,
  RiskBand,
  TrendPoint,
  WaitlistEntry,
  AuditLog,
  Channel,
  VisitType,
} from "./types";
import { addDays, addMinutes, diffDays, nowStamp, slotsForDay, todayStr, weekdayOf } from "./time";
import { scoreNoShow, MODEL_VERSION, DEFAULT_THRESHOLDS, bandFor, suggestedAction } from "./ml";
import { getSetting, setSetting } from "./db";
import { maskPhone, riskOf } from "./format";

type Row = Record<string, unknown>;

const APPT_SELECT = `
  SELECT a.*, p.name AS patient_name, p.phone AS patient_phone,
         d.name AS doctor_name, d.specialty AS doctor_specialty, d.color AS doctor_color, d.room AS room
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN doctors d ON d.id = a.doctor_id
`;

export function mapAppointment(r: Row): Appointment {
  return {
    id: r.id as string,
    patientId: r.patient_id as string,
    doctorId: r.doctor_id as string,
    branchId: r.branch_id as string,
    start: r.start_time as string,
    end: r.end_time as string,
    status: r.status as AppointmentStatus,
    visitType: r.visit_type as VisitType,
    channel: r.channel as Channel,
    riskScore: Number(r.risk_score ?? 0),
    riskBand: r.risk_band as RiskBand,
    riskFactors: safeParse<RiskFactor[]>(r.risk_factors as string, []),
    modelVersion: r.model_version as string,
    leadDays: Number(r.lead_days ?? 0),
    reschedules: Number(r.reschedules ?? 0),
    remindersSent: Number(r.reminders_sent ?? 0),
    confirmed: Number(r.confirmed) === 1,
    waitMinutes: r.wait_minutes === null ? null : Number(r.wait_minutes),
    notes: (r.notes as string) ?? "",
    createdAt: r.created_at as string,
    patientName: r.patient_name as string,
    patientPhone: r.patient_phone as string,
    doctorName: r.doctor_name as string,
    doctorSpecialty: r.doctor_specialty as string,
    doctorColor: r.doctor_color as string,
    room: r.room as string,
  };
}

import type { RiskFactor } from "./types";

function safeParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

// ---------------- Doctors ----------------

export function mapDoctor(r: Row): Doctor {
  return {
    id: r.id as string,
    name: r.name as string,
    specialty: r.specialty as string,
    room: r.room as string,
    branchId: r.branch_id as string,
    durationMin: Number(r.duration_min),
    color: r.color as string,
    maxPerDay: Number(r.max_per_day),
    schedule: safeParse<Record<string, { start: string; end: string }>>(r.schedule as string, {}),
  };
}

export function listDoctors(): Doctor[] {
  return all<Row>(getDb(), "SELECT * FROM doctors ORDER BY id").map(mapDoctor);
}

export function getDoctor(id: string): Doctor | null {
  const r = one<Row>(getDb(), "SELECT * FROM doctors WHERE id = ?", id);
  return r ? mapDoctor(r) : null;
}

export function listBranches(): Branch[] {
  return all<Branch>(getDb(), "SELECT * FROM branches ORDER BY id");
}

// ---------------- Appointments ----------------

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

export function listAppointments(q: AppointmentQuery = {}): Appointment[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (q.date) {
    clauses.push("a.start_time LIKE ?");
    params.push(`${q.date} %`);
  }
  if (q.from) {
    clauses.push("a.start_time >= ?");
    params.push(q.from);
  }
  if (q.to) {
    clauses.push("a.start_time <= ?");
    params.push(q.to);
  }
  if (q.doctorId) {
    clauses.push("a.doctor_id = ?");
    params.push(q.doctorId);
  }
  if (q.patientId) {
    clauses.push("a.patient_id = ?");
    params.push(q.patientId);
  }
  if (q.branchId) {
    clauses.push("a.branch_id = ?");
    params.push(q.branchId);
  }
  if (q.statuses?.length) {
    clauses.push(`a.status IN (${q.statuses.map(() => "?").join(",")})`);
    params.push(...q.statuses);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `${APPT_SELECT} ${where} ORDER BY a.start_time ASC ${q.limit ? `LIMIT ${q.limit}` : ""}`;
  return all<Row>(getDb(), sql, ...params).map(mapAppointment);
}

export function getAppointment(id: string): Appointment | null {
  const r = one<Row>(getDb(), `${APPT_SELECT} WHERE a.id = ?`, id);
  return r ? mapAppointment(r) : null;
}

const ACTIVE_STATUSES: AppointmentStatus[] = ["booked", "confirmed", "arrived", "in_consultation"];

export function findConflict(
  doctorId: string,
  start: string,
  end: string,
  excludeId?: string
): Appointment | null {
  const rows = all<Row>(
    getDb(),
    `${APPT_SELECT} WHERE a.doctor_id = ? AND a.status IN ('booked','confirmed','arrived','in_consultation')
     AND a.start_time < ? AND a.end_time > ? ${excludeId ? "AND a.id <> ?" : ""}`,
    doctorId,
    end,
    start,
    ...(excludeId ? [excludeId] : [])
  );
  return rows.length ? mapAppointment(rows[0]) : null;
}

export function findPatientConflict(
  patientId: string,
  start: string,
  end: string,
  excludeId?: string
): Appointment | null {
  const rows = all<Row>(
    getDb(),
    `${APPT_SELECT} WHERE a.patient_id = ? AND a.status IN ('booked','confirmed','arrived','in_consultation')
     AND a.start_time < ? AND a.end_time > ? ${excludeId ? "AND a.id <> ?" : ""}`,
    patientId,
    end,
    start,
    ...(excludeId ? [excludeId] : [])
  );
  return rows.length ? mapAppointment(rows[0]) : null;
}

// ---------------- Patients ----------------

const PATIENT_SELECT = `
  SELECT p.*,
    (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = p.id
       AND a.start_time >= ? AND a.status IN ('booked','confirmed','arrived','in_consultation')) AS upcoming_count,
    (SELECT MAX(a.risk_score) FROM appointments a WHERE a.patient_id = p.id
       AND a.start_time >= ? AND a.status IN ('booked','confirmed','arrived','in_consultation')) AS upcoming_risk
  FROM patients p
`;

export interface PatientRow extends Row {
  upcoming_count: number;
  upcoming_risk: number | null;
}

export function mapPatient(r: PatientRow): Patient {
  return {
    id: r.id as string,
    name: r.name as string,
    phone: r.phone as string,
    nationalId: r.national_id as string,
    birthYear: Number(r.birth_year),
    gender: r.gender as "male" | "female",
    channelPref: r.channel_pref as Channel,
    consentContact: Number(r.consent_contact) === 1,
    consentAnalysis: Number(r.consent_analysis) === 1,
    notes: (r.notes as string) ?? "",
    createdAt: r.created_at as string,
    noShowRate: Number(r.no_show_rate ?? 0),
    totalVisits: Number(r.total_visits ?? 0),
    lastVisit: r.last_visit as string | null,
    upcomingCount: Number(r.upcoming_count ?? 0),
    riskBand: r.upcoming_risk ? riskOf(Number(r.upcoming_risk)) : riskOf(Number(r.no_show_rate ?? 0) * 100),
  };
}

export function listPatients(search = ""): Patient[] {
  const now = nowStamp();
  const db = getDb();
  const where = search
    ? "WHERE p.name LIKE ? OR p.phone LIKE ? OR p.id LIKE ?"
    : "";
  const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
  const rows = all<PatientRow>(
    db,
    `${PATIENT_SELECT} ${where} ORDER BY p.name ASC`,
    now,
    now,
    ...params
  );
  return rows.map(mapPatient);
}

export function getPatient(id: string): Patient | null {
  const now = nowStamp();
  const row = one<PatientRow>(getDb(), `${PATIENT_SELECT} WHERE p.id = ?`, now, now, id);
  return row ? mapPatient(row) : null;
}

export function createPatient(input: {
  name: string;
  phone: string;
  nationalId?: string;
  birthYear?: number;
  gender?: "male" | "female";
  channelPref?: Channel;
  notes?: string;
}): Patient {
  const db = getDb();
  const id = `p${Date.now().toString(36)}`;
  run(
    db,
    `INSERT INTO patients (id, name, phone, national_id, birth_year, gender, channel_pref, consent_contact, consent_analysis, notes, no_show_rate, total_visits, last_visit, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 0, 0, NULL, ?)`,
    id,
    input.name,
    input.phone,
    input.nationalId ?? "",
    input.birthYear ?? 1990,
    input.gender ?? "male",
    input.channelPref ?? "whatsapp",
    input.notes ?? "",
    nowStamp()
  );
  return getPatient(id)!;
}

export function updatePatientConsent(id: string, field: "consent_contact" | "consent_analysis", value: boolean): void {
  run(getDb(), `UPDATE patients SET ${field} = ? WHERE id = ?`, value ? 1 : 0, id);
}

// ---------------- Booking ----------------

export interface CreateAppointmentInput {
  patientId: string;
  doctorId: string;
  date: string;
  time: string;
  visitType: VisitType;
  channel: Channel;
  notes?: string;
}

export function createAppointment(input: CreateAppointmentInput): { ok: true; appointment: Appointment } | { ok: false; error: string } {
  const db = getDb();
  const doctor = getDoctor(input.doctorId);
  const patient = getPatient(input.patientId);
  if (!doctor || !patient) return { ok: false, error: "الطبيب أو المريض غير موجود" };

  const start = `${input.date} ${input.time}`;
  const end = addMinutes(start, doctor.durationMin);
  const conflict = findConflict(input.doctorId, start, end);
  if (conflict) return { ok: false, error: "هذا الوقت محجوز مسبقًا لنفس الطبيب" };
  const pConflict = findPatientConflict(input.patientId, start, end);
  if (pConflict) return { ok: false, error: "للمريض موعد آخر في نفس الوقت" };

  const thresholds = getSetting(db, "thresholds", DEFAULT_THRESHOLDS);
  const leadDays = diffDays(todayStr(), input.date);
  const result = scoreNoShow(
    {
      leadDays,
      dayOfWeek: weekdayOf(input.date),
      hour: Number(input.time.split(":")[0]),
      visitType: input.visitType,
      channel: input.channel,
      reschedules: 0,
      priorNoShowRate: patient.noShowRate,
      totalVisits: patient.totalVisits,
      daysSinceLastVisit: patient.lastVisit ? diffDays(patient.lastVisit.split(" ")[0], input.date) : null,
      doctorNoShowRate: doctorNoShowRate(input.doctorId),
      confirmed: false,
      remindersSent: 0,
    },
    thresholds
  );

  const id = `a${Date.now().toString(36)}`;
  run(
    db,
    `INSERT INTO appointments (id, patient_id, doctor_id, branch_id, start_time, end_time, status, visit_type, channel, risk_score, risk_band, risk_factors, model_version, lead_days, reschedules, reminders_sent, confirmed, wait_minutes, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'booked', ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, NULL, ?, ?)`,
    id,
    input.patientId,
    input.doctorId,
    doctor.branchId,
    start,
    end,
    input.visitType,
    input.channel,
    result.score,
    result.band,
    JSON.stringify(result.factors),
    result.modelVersion,
    leadDays,
    input.notes ?? "",
    nowStamp()
  );

  return { ok: true, appointment: getAppointment(id)! };
}

export function rescheduleAppointment(
  id: string,
  date: string,
  time: string
): { ok: true; appointment: Appointment } | { ok: false; error: string } {
  const db = getDb();
  const appt = getAppointment(id);
  if (!appt) return { ok: false, error: "الموعد غير موجود" };
  const doctor = getDoctor(appt.doctorId);
  if (!doctor) return { ok: false, error: "الطبيب غير موجود" };
  const start = `${date} ${time}`;
  const end = addMinutes(start, doctor.durationMin);

  const conflict = findConflict(appt.doctorId, start, end, id);
  if (conflict) return { ok: false, error: "هذا الوقت محجوز مسبقًا لنفس الطبيب" };
  const pConflict = findPatientConflict(appt.patientId, start, end, id);
  if (pConflict) return { ok: false, error: "للمريض موعد آخر في نفس الوقت" };

  const patient = getPatient(appt.patientId);
  const thresholds = getSetting(db, "thresholds", DEFAULT_THRESHOLDS);
  const leadDays = diffDays(todayStr(), date);
  const result = scoreNoShow(
    {
      leadDays,
      dayOfWeek: weekdayOf(date),
      hour: Number(time.split(":")[0]),
      visitType: appt.visitType,
      channel: appt.channel,
      reschedules: appt.reschedules + 1,
      priorNoShowRate: patient?.noShowRate ?? 0,
      totalVisits: patient?.totalVisits ?? 0,
      daysSinceLastVisit: patient?.lastVisit ? diffDays(patient.lastVisit.split(" ")[0], date) : null,
      doctorNoShowRate: doctorNoShowRate(appt.doctorId),
      confirmed: false,
      remindersSent: 0,
    },
    thresholds
  );

  run(
    db,
    `UPDATE appointments SET start_time = ?, end_time = ?, lead_days = ?, reschedules = reschedules + 1,
       status = 'booked', confirmed = 0, reminders_sent = 0, risk_score = ?, risk_band = ?, risk_factors = ?, model_version = ?
     WHERE id = ?`,
    start,
    end,
    leadDays,
    result.score,
    result.band,
    JSON.stringify(result.factors),
    result.modelVersion,
    id
  );
  return { ok: true, appointment: getAppointment(id)! };
}

export function updateAppointmentStatus(
  id: string,
  status: AppointmentStatus
): { ok: true; appointment: Appointment } | { ok: false; error: string } {
  const db = getDb();
  const appt = getAppointment(id);
  if (!appt) return { ok: false, error: "الموعد غير موجود" };

  const confirmed = status === "confirmed" || status === "arrived" || status === "in_consultation" || status === "completed";
  const reminders = confirmed ? Math.max(1, appt.remindersSent) : appt.remindersSent;
  let risk = { score: appt.riskScore, band: appt.riskBand, factors: appt.riskFactors };
  if (confirmed && !appt.confirmed) {
    const patient = getPatient(appt.patientId);
    const thresholds = getSetting(db, "thresholds", DEFAULT_THRESHOLDS);
    const result = scoreNoShow(
      {
        leadDays: appt.leadDays,
        dayOfWeek: weekdayOf(appt.start.split(" ")[0]),
        hour: Number(appt.start.split(" ")[1].split(":")[0]),
        visitType: appt.visitType,
        channel: appt.channel,
        reschedules: appt.reschedules,
        priorNoShowRate: patient?.noShowRate ?? 0,
        totalVisits: patient?.totalVisits ?? 0,
        daysSinceLastVisit: patient?.lastVisit ? diffDays(patient.lastVisit.split(" ")[0], appt.start.split(" ")[0]) : null,
        doctorNoShowRate: doctorNoShowRate(appt.doctorId),
        confirmed: true,
        remindersSent: reminders,
      },
      thresholds
    );
    risk = result;
  }

  run(
    db,
    `UPDATE appointments SET status = ?, confirmed = ?, reminders_sent = ?, risk_score = ?, risk_band = ?, risk_factors = ?
     WHERE id = ?`,
    status,
    confirmed ? 1 : appt.confirmed ? 1 : 0,
    reminders,
    risk.score,
    risk.band,
    JSON.stringify(risk.factors),
    id
  );
  return { ok: true, appointment: getAppointment(id)! };
}

export function doctorNoShowRate(doctorId: string): number {
  const row = one<{ rate: number }>(
    getDb(),
    `SELECT AVG(CASE WHEN status = 'no_show' THEN 1.0 ELSE 0.0 END) AS rate
     FROM appointments WHERE doctor_id = ? AND status IN ('completed','no_show')`,
    doctorId
  );
  return Number(row?.rate ?? 0.15);
}

// ---------------- Risk / actions ----------------

export function listUpcomingRisk(limit = 60): Appointment[] {
  const today = todayStr();
  return listAppointments({
    from: `${today} 00:00`,
    statuses: ["booked", "confirmed"],
  })
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, limit);
}

export function recordRiskAction(
  appointmentId: string,
  action: "call" | "remind" | "waitlist" | "confirm"
): { ok: boolean; error?: string } {
  const db = getDb();
  const appt = getAppointment(appointmentId);
  if (!appt) return { ok: false, error: "الموعد غير موجود" };
  const now = nowStamp();

  const patient = getPatient(appt.patientId);
  if ((action === "call" || action === "remind") && patient && !patient.consentContact) {
    return { ok: false, error: "لا توجد موافقة تواصل مسجلة لهذا المريض" };
  }

  if (action === "call" || action === "confirm") {
    run(
      db,
      "INSERT INTO reminders (id, appointment_id, channel, status, created_at) VALUES (?, ?, 'call', 'done', ?)",
      `r${Date.now().toString(36)}`,
      appointmentId,
      now
    );
    const updated = updateAppointmentStatus(appointmentId, "confirmed");
    if (!updated.ok) return { ok: false, error: updated.error };
    return { ok: true };
  }

  if (action === "remind") {
    run(
      db,
      "INSERT INTO reminders (id, appointment_id, channel, status, created_at) VALUES (?, ?, ?, 'sent', ?)",
      `r${Date.now().toString(36)}`,
      appointmentId,
      appt.channel === "sms" ? "sms" : "whatsapp",
      now
    );
    run(db, "UPDATE appointments SET reminders_sent = reminders_sent + 1 WHERE id = ?", appointmentId);
    return { ok: true };
  }

  if (action === "waitlist") {
    const existing = one(
      db,
      "SELECT id FROM waitlist WHERE patient_id = ? AND status = 'waiting'",
      appt.patientId
    );
    if (existing) return { ok: false, error: "المريض موجود بالفعل في قائمة الانتظار" };
    run(
      db,
      `INSERT INTO waitlist (id, patient_id, doctor_id, preferred_date, preferred_time, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'waiting', ?)`,
      `w${Date.now().toString(36)}`,
      appt.patientId,
      appt.doctorId,
      appt.start.split(" ")[0],
      appt.start.split(" ")[1],
      now
    );
    return { ok: true };
  }

  return { ok: false, error: "إجراء غير معروف" };
}

// ---------------- Waitlist ----------------

export function listWaitlist(): WaitlistEntry[] {
  const rows = all<Row>(
    getDb(),
    `SELECT w.*, p.name AS patient_name, d.name AS doctor_name
     FROM waitlist w JOIN patients p ON p.id = w.patient_id JOIN doctors d ON d.id = w.doctor_id
     WHERE w.status = 'waiting' ORDER BY w.created_at ASC`
  );
  return rows.map((r) => ({
    id: r.id as string,
    patientId: r.patient_id as string,
    doctorId: r.doctor_id as string,
    preferredDate: r.preferred_date as string,
    preferredTime: r.preferred_time as string,
    status: r.status as WaitlistEntry["status"],
    createdAt: r.created_at as string,
    patientName: r.patient_name as string,
    doctorName: r.doctor_name as string,
  }));
}

// ---------------- Audit ----------------

export function logAction(
  actorId: string | null,
  actorName: string,
  actorRole: string,
  action: string,
  entity: string,
  entityId: string,
  details: string
): void {
  run(
    getDb(),
    `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, entity, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    `lg${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`,
    actorId,
    actorName,
    actorRole,
    action,
    entity,
    entityId,
    details,
    nowStamp()
  );
}

export function listAudit(limit = 40): AuditLog[] {
  return all<Row>(
    getDb(),
    "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?",
    limit
  ).map((r) => ({
    id: r.id as string,
    actorName: (r.actor_name as string) ?? "",
    actorRole: (r.actor_role as AuditLog["actorRole"]) ?? "reception",
    action: (r.action as string) ?? "",
    entity: (r.entity as string) ?? "",
    entityId: (r.entity_id as string) ?? "",
    details: (r.details as string) ?? "",
    createdAt: (r.created_at as string) ?? "",
  }));
}

// ---------------- Dashboard ----------------

export interface DashboardData {
  kpis: Kpis;
  trend: TrendPoint[];
  heat: HeatCell[];
  doctors: DoctorUtil[];
  insights: Insight[];
}

export function getDashboard(days = 7, branchId = "all", doctorId = "all"): DashboardData {
  const db = getDb();
  const today = todayStr();
  const from = addDays(today, -(days - 1));
  const to = addDays(today, 1);
  const now = nowStamp();

  const doctorFilter = doctorId !== "all" ? doctorId : null;
  const branchFilter = branchId !== "all" ? branchId : null;

  const doctorsAll = listDoctors().filter(
    (d) => (!doctorFilter || d.id === doctorFilter) && (!branchFilter || d.branchId === branchFilter)
  );
  const doctorIds = doctorsAll.map((d) => d.id);

  const rangeClause = `a.start_time >= ? AND a.start_time < ?`;
  const baseParams: unknown[] = [`${from} 00:00`, `${to} 00:00`];
  if (branchFilter) baseParams.push(branchFilter);
  const branchClause = branchFilter ? " AND a.branch_id = ?" : "";

  const appointments = all<Row>(
    db,
    `${APPT_SELECT} WHERE ${rangeClause}${branchClause}`,
    ...baseParams
  ).map(mapAppointment);
  const scoped = doctorFilter ? appointments.filter((a) => a.doctorId === doctorFilter) : appointments;

  const finished = scoped.filter((a) => a.status === "completed" || a.status === "no_show");
  const noShows = finished.filter((a) => a.status === "no_show").length;
  const noShowRate = finished.length ? noShows / finished.length : 0;

  const prevFrom = addDays(from, -days);
  const prevParams: unknown[] = [`${prevFrom} 00:00`, `${from} 00:00`];
  if (branchFilter) prevParams.push(branchFilter);
  const prevAppts = all<Row>(
    db,
    `${APPT_SELECT} WHERE a.start_time >= ? AND a.start_time < ?${branchClause}`,
    ...prevParams
  ).map(mapAppointment);
  const prevScoped = doctorFilter ? prevAppts.filter((a) => a.doctorId === doctorFilter) : prevAppts;
  const prevFinished = prevScoped.filter((a) => a.status === "completed" || a.status === "no_show");
  const prevNoShows = prevFinished.filter((a) => a.status === "no_show").length;
  const prevRate = prevFinished.length ? prevNoShows / prevFinished.length : 0;

  // Capacity: slots offered by each doctor across the range.
  let capacity = 0;
  const daysInRange: string[] = [];
  for (let i = 0; i < days; i++) daysInRange.push(addDays(from, i));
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
  const confirmedCount = reminded.filter((a) => a.confirmed).length;
  const confirmRate = reminded.length ? confirmedCount / reminded.length : 0;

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
    const day = a.start.split(" ")[0];
    const entry = trendMap.get(day) ?? { noShow: 0, finished: 0 };
    if (a.status === "no_show") entry.noShow += 1;
    entry.finished += 1;
    trendMap.set(day, entry);
  }
  const trend: TrendPoint[] = daysInRange.map((day) => {
    const entry = trendMap.get(day);
    const weekday = weekdayOf(day);
    const dayNames = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    return {
      date: day,
      label: dayNames[weekday],
      rate: entry && entry.finished ? entry.noShow / entry.finished : 0,
      count: entry?.finished ?? 0,
    };
  });

  // Heatmap over the last 30 days (ignore period filter for stability).
  const heatFrom = addDays(today, -29);
  const heatAppts = all<Row>(
    db,
    `${APPT_SELECT} WHERE a.start_time >= ? AND a.status IN ('completed','no_show')${branchClause}`,
    `${heatFrom} 00:00`,
    ...(branchFilter ? [branchFilter] : [])
  ).map(mapAppointment);
  const heatScoped = doctorFilter ? heatAppts.filter((a) => a.doctorId === doctorFilter) : heatAppts;
  const heatMap = new Map<string, HeatCell>();
  for (const a of heatScoped) {
    const hour = Number(a.start.split(" ")[1].split(":")[0]);
    const day = weekdayOf(a.start.split(" ")[0]);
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
    for (const day of daysInRange) {
      cap += slotsForDay(d.schedule, weekdayOf(day), d.durationMin).length;
    }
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

  // Insights from the last 30 days.
  const insightsFrom = addDays(today, -29);
  const insightAppts = all<Row>(
    db,
    `${APPT_SELECT} WHERE a.start_time >= ? AND a.start_time < ?${branchClause}`,
    `${insightsFrom} 00:00`,
    `${to} 00:00`,
    ...(branchFilter ? [branchFilter] : [])
  ).map(mapAppointment);
  const insightScoped = doctorFilter ? insightAppts.filter((a) => a.doctorId === doctorFilter) : insightAppts;
  const insights = buildInsights(insightScoped);

  return { kpis, trend, heat, doctors: utilizationByDoctor, insights };
}

function buildInsights(appts: Appointment[]): Insight[] {
  const insights: Insight[] = [];
  const finished = appts.filter((a) => a.status === "completed" || a.status === "no_show");

  // 1. Worst hour of day.
  const byHour = new Map<number, { noShow: number; total: number }>();
  for (const a of finished) {
    const hour = Number(a.start.split(" ")[1].split(":")[0]);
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

export function getTodayStats(): {
  total: number;
  arrived: number;
  noShow: number;
  remaining: number;
  completed: number;
} {
  const today = todayStr();
  const appts = listAppointments({ date: today });
  return {
    total: appts.filter((a) => a.status !== "cancelled").length,
    arrived: appts.filter((a) => a.status === "arrived" || a.status === "in_consultation").length,
    noShow: appts.filter((a) => a.status === "no_show").length,
    remaining: appts.filter(
      (a) => a.status === "booked" || a.status === "confirmed"
    ).length,
    completed: appts.filter((a) => a.status === "completed").length,
  };
}

export function getAppointmentsForRiskDay(date?: string): Appointment[] {
  const target = date ?? addDays(todayStr(), 1);
  return listAppointments({ date: target, statuses: ["booked", "confirmed"] }).sort(
    (a, b) => b.riskScore - a.riskScore
  );
}

export { suggestedAction, bandFor, MODEL_VERSION, maskPhone };
