export type Role = "admin" | "manager" | "reception" | "doctor";

export type AppointmentStatus =
  | "booked"
  | "confirmed"
  | "arrived"
  | "in_consultation"
  | "completed"
  | "no_show"
  | "cancelled";

export type RiskBand = "low" | "medium" | "high";
export type VisitType = "first" | "followup";
export type Channel = "whatsapp" | "sms" | "call" | "online" | "walkin";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  doctorId: string | null;
  branchId: string;
  avatarColor: string;
}

export interface Branch {
  id: string;
  name: string;
  address: string;
  phone: string;
}

/** Working hours per weekday, keyed "0".."6" (0 = Sunday). Missing day = day off. */
export type WeeklySchedule = Record<string, { start: string; end: string }>;

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  room: string;
  branchId: string;
  durationMin: number;
  color: string;
  maxPerDay: number;
  schedule: WeeklySchedule;
}

export interface Patient {
  id: string;
  name: string;
  phone: string;
  nationalId: string;
  birthYear: number | null;
  gender: "male" | "female" | null;
  channelPref: Channel;
  consentContact: boolean;
  consentAnalysis: boolean;
  notes: string;
  createdAt: string;
  noShowRate: number;
  totalVisits: number;
  lastVisit: string | null;
  upcomingCount: number;
  riskBand: RiskBand;
}

export interface RiskFactor {
  label: string;
  impact: number;
  direction: "up" | "down";
}

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  branchId: string;
  start: string; // YYYY-MM-DD HH:MM (Africa/Cairo local)
  end: string;
  status: AppointmentStatus;
  visitType: VisitType;
  channel: Channel;
  riskScore: number;
  riskBand: RiskBand;
  riskFactors: RiskFactor[];
  modelVersion: string;
  leadDays: number;
  reschedules: number;
  remindersSent: number;
  confirmed: boolean;
  waitMinutes: number | null;
  notes: string;
  createdAt: string;
  // joined
  patientName?: string;
  patientPhone?: string;
  doctorName?: string;
  doctorSpecialty?: string;
  doctorColor?: string;
  room?: string;
}

export interface WaitlistEntry {
  id: string;
  patientId: string;
  doctorId: string;
  preferredDate: string;
  preferredTime: string;
  status: "waiting" | "offered" | "booked" | "expired";
  createdAt: string;
  patientName?: string;
  doctorName?: string;
}

export interface AuditLog {
  id: string;
  actorName: string;
  actorRole: Role | "patient" | "system";
  action: string;
  entity: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface DashboardFilters {
  days: number;
  branchId: string;
  doctorId: string;
}

export interface Kpis {
  noShowRate: number;
  noShowRatePrev: number;
  utilization: number;
  avgWait: number;
  confirmRate: number;
  appointmentsCount: number;
  noShowCount: number;
}

export interface TrendPoint {
  date: string;
  label: string;
  rate: number;
  count: number;
}

export interface HeatCell {
  day: number;
  hour: number;
  rate: number;
  count: number;
}

export interface DoctorUtil {
  doctorId: string;
  name: string;
  specialty: string;
  booked: number;
  capacity: number;
  rate: number;
  color: string;
}

export interface Insight {
  id: string;
  title: string;
  body: string;
  action: string;
  tone: "warning" | "info" | "positive";
  metric: string;
}
