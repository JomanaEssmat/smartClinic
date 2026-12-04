import type { AppointmentStatus, Channel, RiskBand, Role, VisitType } from "./types";

export function maskPhone(phone: string): string {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

export function initials(name: string): string {
  const clean = name.replace(/^د\.\s*/, "").replace(/^الدكتور\s*/, "");
  const parts = clean.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2);
  return (parts[0][0] ?? "") + (parts[1][0] ?? "");
}

export function pct(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function num(value: number): string {
  return new Intl.NumberFormat("ar-EG-u-nu-latn").format(value);
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  booked: "محجوز",
  confirmed: "مؤكد",
  arrived: "وصل",
  in_consultation: "قيد الكشف",
  completed: "مكتمل",
  no_show: "لم يحضر",
  cancelled: "ملغي",
};

export const STATUS_CLASSES: Record<AppointmentStatus, string> = {
  booked: "bg-slate-100 text-slate-600 border-slate-200",
  confirmed: "bg-teal-50 text-teal-700 border-teal-200",
  arrived: "bg-sky-50 text-sky-700 border-sky-200",
  in_consultation: "bg-indigo-50 text-indigo-700 border-indigo-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  no_show: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-slate-50 text-slate-400 border-slate-200",
};

export const RISK_LABEL: Record<RiskBand, string> = {
  low: "خطورة منخفضة",
  medium: "خطورة متوسطة",
  high: "خطورة مرتفعة",
};

export const RISK_SHORT: Record<RiskBand, string> = {
  low: "منخفض",
  medium: "متوسط",
  high: "مرتفع",
};

export const RISK_DOT: Record<RiskBand, string> = {
  low: "bg-emerald-500",
  medium: "bg-amber-500",
  high: "bg-rose-500",
};

export const VISIT_LABEL: Record<VisitType, string> = {
  first: "كشف أول",
  followup: "متابعة",
};

export const CHANNEL_LABEL: Record<Channel, string> = {
  whatsapp: "واتساب",
  sms: "رسالة نصية",
  call: "مكالمة",
  online: "أونلاين",
  walkin: "بدون موعد",
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "مدير النظام",
  manager: "مدير العيادة",
  reception: "الاستقبال",
  doctor: "طبيب",
};

export function riskOf(rate: number): RiskBand {
  if (rate >= 65) return "high";
  if (rate >= 40) return "medium";
  return "low";
}

export function relativeTimeAr(stamp: string): string {
  const diff = Date.now() - new Date(
    Number(stamp.slice(0, 4)),
    Number(stamp.slice(5, 7)) - 1,
    Number(stamp.slice(8, 10)),
    Number(stamp.slice(11, 13)),
    Number(stamp.slice(14, 16))
  ).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${mins} دقيقة`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.round(hours / 24);
  return `منذ ${days} يوم`;
}

export function pluralAr(n: number, one: string, two: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n <= 10) return `${n} ${many}`;
  return `${n} ${many}`;
}
