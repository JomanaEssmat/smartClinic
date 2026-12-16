/**
 * Features of the learned part of the no-show model. The training script
 * (scripts/train-model.ts) and the app (lib/ml.ts) both call this, so a
 * feature is computed the same way when the model learns it and when it is used.
 *
 * Only signals that exist both in the public training data and in the clinic's
 * records are learned. Demographics (age, gender, social benefits) are left out
 * on purpose; docs/model-card.md measures what that costs.
 */

export interface CoreInput {
  /** Days between booking and the appointment (0 = same day). */
  leadDays: number;
  /** Share of the patient's finished appointments that were no-shows, known at booking time (0..1). */
  priorNoShowRate: number;
  /** Completed (attended) appointments before this booking. */
  totalVisits: number;
}

export const CORE_FEATURES = [
  "lead_log",
  "same_day",
  "prior_no_show_rate",
  "prior_visits_log",
  "no_history",
] as const;

export type CoreFeature = (typeof CORE_FEATURES)[number];

export function coreFeatures(input: CoreInput): Record<CoreFeature, number> {
  const lead = Math.max(0, input.leadDays);
  const visits = Math.max(0, input.totalVisits);
  const rate = Math.min(1, Math.max(0, input.priorNoShowRate));
  return {
    lead_log: Math.log1p(Math.min(lead, 180)),
    same_day: lead === 0 ? 1 : 0,
    prior_no_show_rate: rate,
    prior_visits_log: Math.log1p(Math.min(visits, 100)),
    no_history: visits === 0 && rate === 0 ? 1 : 0,
  };
}
