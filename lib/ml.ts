import type { Channel, RiskBand, RiskFactor, VisitType } from "./types";
import model from "./ml-model.json";
import { coreFeatures, type CoreFeature } from "./ml-features";

/**
 * No-show risk model, v2.
 *
 * 1. A logistic regression learned from 110k real appointments (the public
 *    "Medical Appointment No Shows" dataset), on signals the clinic also has:
 *    how far ahead the visit was booked and the patient's attendance history.
 *    Weights and test metrics live in ./ml-model.json, produced by
 *    `npm run ml:train`; see docs/model-card.md.
 * 2. Three clinic adjustments the public data cannot teach (confirmation,
 *    reschedules, evening slots). They are set by hand, kept small, and listed
 *    in the model card as assumptions to replace with the clinic's own data.
 *
 * Each factor's contribution is reported in percentage points of risk.
 */
export const MODEL_VERSION = model.version;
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
// dayOfWeek, visitType, channel, daysSinceLastVisit, doctorNoShowRate and
// remindersSent are accepted for compatibility with v1 but not used: the
// training data showed no reliable, transferable effect for them.

export interface ScoreResult {
  score: number; // 0..100
  band: RiskBand;
  factors: RiskFactor[];
  modelVersion: string;
}

/** High = the riskiest ~10% of appointments in the training data, medium = the next ~20%. */
export const DEFAULT_THRESHOLDS: { medium: number; high: number } = model.thresholds;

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

/** Hand-set log-odds shifts for signals absent from the training data (see the model card). */
export const CLINIC_ADJUSTMENTS = {
  confirmed: -1.2,
  perReschedule: 0.25,
  maxReschedules: 3,
  eveningFromHour: 17,
  evening: 0.25,
} as const;

const WEIGHTS = new Map(model.features.map((f) => [f.name as CoreFeature, f]));
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

function learnedPart(features: Record<CoreFeature, number>, names: CoreFeature[]): number {
  return names.reduce((sum, name) => {
    const w = WEIGHTS.get(name);
    return w ? sum + w.weight * (features[name] - w.mean) : sum;
  }, 0);
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function scoreNoShow(input: ScoreInput, thresholds = DEFAULT_THRESHOLDS): ScoreResult {
  const f = coreFeatures(input);

  // Log-odds relative to an average appointment, grouped into explainable factors.
  const leadZ = learnedPart(f, ["lead_log", "same_day"]);
  const historyZ = learnedPart(f, ["prior_no_show_rate", "prior_visits_log", "no_history"]);
  const baseZ =
    model.intercept + model.features.reduce((sum, w) => sum + w.weight * w.mean, 0);

  const parts: { label: string; z: number }[] = [];

  const lead = Math.max(0, Math.round(input.leadDays));
  parts.push({
    label:
      lead === 0
        ? "حجز في نفس يوم الكشف"
        : leadZ > 0
          ? `حجز قبل الموعد بـ ${lead} ${plural(lead, "يوم", "يومًا")}`
          : `حجز قريب من الموعد (${lead} ${plural(lead, "يوم", "أيام")})`,
    z: leadZ,
  });

  const visits = Math.max(0, input.totalVisits);
  parts.push({
    label:
      input.priorNoShowRate > 0
        ? `غياب سابق بنسبة ${Math.round(input.priorNoShowRate * 100)}%`
        : visits === 0
          ? "لا يوجد سجل حضور سابق"
          : `حضر كل مواعيده السابقة (${visits})`,
    z: historyZ,
  });

  if (input.confirmed) parts.push({ label: "أكّد الموعد", z: CLINIC_ADJUSTMENTS.confirmed });
  const reschedules = Math.min(Math.max(0, input.reschedules), CLINIC_ADJUSTMENTS.maxReschedules);
  if (reschedules > 0) {
    parts.push({
      label: `أعاد الجدولة ${input.reschedules === 1 ? "مرة" : input.reschedules === 2 ? "مرتين" : `${input.reschedules} مرات`}`,
      z: reschedules * CLINIC_ADJUSTMENTS.perReschedule,
    });
  }
  if (input.hour >= CLINIC_ADJUSTMENTS.eveningFromHour) {
    parts.push({ label: `موعد مسائي (${input.hour}:00)`, z: CLINIC_ADJUSTMENTS.evening });
  }

  const z = baseZ + parts.reduce((sum, p) => sum + p.z, 0);
  const p = sigmoid(z);
  const score = Math.round(Math.min(0.99, Math.max(0.01, p)) * 100);

  // A factor's impact: how many points the risk would drop if it were average.
  const factors: RiskFactor[] = parts
    .map((part) => ({ label: part.label, impact: Math.round((p - sigmoid(z - part.z)) * 100) }))
    .filter((c) => c.impact !== 0)
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    .slice(0, 4)
    .map((c) => ({ label: c.label, impact: c.impact, direction: c.impact > 0 ? "up" : "down" }));

  return {
    score,
    band: bandFor(score, thresholds),
    factors,
    modelVersion: MODEL_VERSION,
  };
}

/** Headline test metrics, for showing in the app. */
export const MODEL_SUMMARY = {
  appointments: model.dataset.appointments,
  rocAuc: model.metrics.rocAuc,
  prAuc: model.metrics.prAuc,
  baseRate: model.dataset.testNoShowRate,
  top20Precision: model.metrics.top20.precision,
  top20Recall: model.metrics.top20.recall,
  ece: model.metrics.ece,
};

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
