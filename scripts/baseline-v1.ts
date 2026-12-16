/**
 * The first, hand-weighted model (v1.3.0), kept only as a baseline for
 * scripts/train-model.ts. The app uses lib/ml.ts.
 */
import type { Channel, RiskBand, RiskFactor, VisitType } from "../lib/types";

export const MODEL_VERSION = "no-show-v1.3.0";

export interface ScoreInput {
  leadDays: number;
  dayOfWeek: number; // 0 = Sunday
  hour: number;
  visitType: VisitType;
  channel: Channel;
  reschedules: number;
  priorNoShowRate: number; // 0..1
  totalVisits: number;
  daysSinceLastVisit: number | null;
  doctorNoShowRate: number; // 0..1
  confirmed: boolean;
  remindersSent: number;
}

export interface ScoreResult {
  score: number; // 0..100
  band: RiskBand;
  factors: RiskFactor[];
  modelVersion: string;
}

export const DEFAULT_THRESHOLDS = { medium: 40, high: 65 };

export function bandFor(score: number, thresholds = DEFAULT_THRESHOLDS): RiskBand {
  if (score >= thresholds.high) return "high";
  if (score >= thresholds.medium) return "medium";
  return "low";
}

const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const CHANNEL_LABEL: Record<Channel, string> = {
  whatsapp: "واتساب",
  sms: "رسالة نصية",
  call: "مكالمة",
  online: "أونلاين",
  walkin: "بدون موعد",
};

/**
 * Deterministic no-show risk model.
 * Logistic regression over interpretable features; calibrated to produce
 * a spread of scores on realistic clinic data. Contributions are expressed
 * as risk points (approximate percentage-point shifts) for the UI.
 */
export function scoreNoShow(input: ScoreInput, thresholds = DEFAULT_THRESHOLDS): ScoreResult {
  const contributions: { key: string; label: string; impact: number }[] = [];

  let z = -1.75;

  // Lead time: bookings made far in advance are more likely to be forgotten.
  const leadImpact = Math.min(input.leadDays, 28) * 2.1;
  if (input.leadDays >= 14) {
    contributions.push({
      key: "lead",
      label: `حجز قبل الموعد بـ ${input.leadDays} يوم`,
      impact: Math.round(leadImpact),
    });
  }
  z += leadImpact / 20;

  // Time of day: late afternoon and evening are riskier.
  if (input.hour >= 17) {
    contributions.push({
      key: "late",
      label: `موعد مساء (${input.hour}:00)`,
      impact: 16,
    });
    z += 0.42;
  } else if (input.hour >= 15) {
    z += 0.18;
  } else if (input.hour < 10) {
    z -= 0.12;
  }

  // Day of week: end-of-week fatigue.
  if (input.dayOfWeek === 4) {
    contributions.push({ key: "thu", label: "مواعيد الخميس", impact: 7 });
    z += 0.2;
  } else if (input.dayOfWeek === 6) {
    z -= 0.1;
  }

  // Visit type.
  if (input.visitType === "first") {
    contributions.push({ key: "first", label: "زيارة أولى للمريض", impact: 9 });
    z += 0.34;
  }

  // Booking channel.
  const channelZ: Record<Channel, number> = {
    sms: 0.55,
    call: 0.35,
    online: 0.12,
    whatsapp: -0.3,
    walkin: -1.2,
  };
  z += channelZ[input.channel];
  if (input.channel === "sms") {
    contributions.push({ key: "channel", label: "قناة الحجز: رسالة نصية", impact: 13 });
  } else if (input.channel === "whatsapp") {
    contributions.push({ key: "channel", label: "قناة الحجز: واتساب", impact: -8 });
  }

  // Reschedules.
  if (input.reschedules > 0) {
    contributions.push({
      key: "resched",
      label: `أعاد الجدولة ${input.reschedules} ${input.reschedules === 1 ? "مرة" : "مرات"}`,
      impact: 10 + input.reschedules * 6,
    });
    z += 0.3 * input.reschedules;
  }

  // Patient history.
  if (input.priorNoShowRate > 0) {
    const impact = Math.round(input.priorNoShowRate * 34);
    contributions.push({
      key: "history",
      label: `غياب سابق بنسبة ${Math.round(input.priorNoShowRate * 100)}%`,
      impact,
    });
    z += input.priorNoShowRate * 1.7;
  }
  if (input.totalVisits === 0) {
    z += 0.25;
  } else if (input.totalVisits >= 5) {
    contributions.push({ key: "loyal", label: "مريض منتظم (5+ زيارات)", impact: -8 });
    z -= 0.2;
  }
  if (input.daysSinceLastVisit !== null && input.daysSinceLastVisit > 180) {
    contributions.push({
      key: "stale",
      label: "آخر زيارة قبل أكثر من 6 أشهر",
      impact: 7,
    });
    z += 0.24;
  }

  // Doctor's own no-show pattern.
  z += input.doctorNoShowRate * 1.1;
  if (input.doctorNoShowRate > 0.25) {
    contributions.push({ key: "doctor", label: "طبيب ذو نسبة غياب مرتفعة", impact: 6 });
  }

  // Confirmation after reminder is the strongest protective signal.
  if (input.confirmed) {
    contributions.push({ key: "confirmed", label: "أكّد الموعد بعد التذكير", impact: -26 });
    z -= 1.35;
  } else if (input.remindersSent > 0) {
    z -= 0.18;
  }

  if (input.remindersSent > 0 && !input.confirmed) {
    contributions.push({ key: "unconfirmed", label: "لم يؤكد رغم إرسال تذكير", impact: 8 });
    z += 0.12;
  }

  const p = 1 / (1 + Math.exp(-z));
  const score = Math.round(Math.min(0.97, Math.max(0.02, p)) * 100);

  const factors: RiskFactor[] = contributions
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    .slice(0, 4)
    .map((c) => ({
      label: c.label,
      impact: c.impact,
      direction: c.impact >= 0 ? "up" : "down",
    }));

  return {
    score,
    band: bandFor(score, thresholds),
    factors,
    modelVersion: MODEL_VERSION,
  };
}

export function riskLabel(band: RiskBand): string {
  switch (band) {
    case "high":
      return "مرتفع";
    case "medium":
      return "متوسط";
    default:
      return "منخفض";
  }
}

export function suggestedAction(band: RiskBand): string {
  switch (band) {
    case "high":
      return "مكالمة من الاستقبال + احتياطي من قائمة الانتظار";
    case "medium":
      return "تذكير إضافي + طلب تأكيد + رابط إعادة جدولة";
    default:
      return "تذكير عادي قبل الموعد بـ 24 ساعة";
  }
}

export function dayNameAr(day: number): string {
  return DAY_NAMES[day] ?? "";
}

export function channelLabel(channel: Channel): string {
  return CHANNEL_LABEL[channel];
}

export function primaryFactor(factors: RiskFactor[]): string {
  const top = [...factors].sort((a, b) => b.impact - a.impact)[0];
  return top ? top.label : "لا توجد عوامل مؤثرة";
}
