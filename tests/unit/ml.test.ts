import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS, MODEL_VERSION, bandFor, scoreNoShow, type ScoreInput } from "@/lib/ml";
import model from "@/lib/ml-model.json";

const input = (over: Partial<ScoreInput> = {}): ScoreInput => ({
  leadDays: 7,
  dayOfWeek: 1,
  hour: 11,
  visitType: "followup",
  channel: "whatsapp",
  reschedules: 0,
  priorNoShowRate: 0,
  totalVisits: 3,
  daysSinceLastVisit: 30,
  doctorNoShowRate: 0.2,
  confirmed: false,
  remindersSent: 0,
  ...over,
});

describe("scoreNoShow (trained model)", () => {
  it("uses the trained model version", () => {
    expect(scoreNoShow(input()).modelVersion).toBe(MODEL_VERSION);
    expect(MODEL_VERSION).toBe(model.version);
  });

  it("matches the trained weights for a plain appointment", () => {
    // No adjustments apply, so the score is the logistic regression alone.
    const f = { lead_log: Math.log1p(7), same_day: 0, prior_no_show_rate: 0, prior_visits_log: Math.log1p(3), no_history: 0 };
    const z = model.intercept + model.features.reduce((s, w) => s + w.weight * f[w.name as keyof typeof f], 0);
    expect(scoreNoShow(input()).score).toBe(Math.round(100 / (1 + Math.exp(-z))));
  });

  it("rises with lead time and with past no-shows", () => {
    expect(scoreNoShow(input({ leadDays: 30 })).score).toBeGreaterThan(scoreNoShow(input({ leadDays: 3 })).score);
    expect(scoreNoShow(input({ priorNoShowRate: 0.5 })).score).toBeGreaterThan(scoreNoShow(input()).score);
  });

  it("is lowest for same-day bookings", () => {
    expect(scoreNoShow(input({ leadDays: 0 })).score).toBeLessThan(scoreNoShow(input({ leadDays: 1 })).score);
  });

  it("drops when the patient confirms", () => {
    const before = scoreNoShow(input({ leadDays: 30 }));
    const after = scoreNoShow(input({ leadDays: 30, confirmed: true }));
    expect(after.score).toBeLessThan(before.score);
    expect(after.factors.some((f) => f.label === "أكّد الموعد" && f.direction === "down")).toBe(true);
  });

  it("ignores demographics and other unused inputs", () => {
    const a = scoreNoShow(input({ channel: "sms", dayOfWeek: 4, visitType: "first", doctorNoShowRate: 0.9 }));
    expect(a.score).toBe(scoreNoShow(input()).score);
  });

  it("stays within 1..99 and explains at most four factors", () => {
    for (const leadDays of [0, 1, 30, 400]) {
      for (const priorNoShowRate of [0, 1]) {
        const r = scoreNoShow(input({ leadDays, priorNoShowRate, reschedules: 9, hour: 20 }));
        expect(r.score).toBeGreaterThanOrEqual(1);
        expect(r.score).toBeLessThanOrEqual(99);
        expect(r.factors.length).toBeLessThanOrEqual(4);
      }
    }
  });

  it("bands by the thresholds", () => {
    expect(bandFor(DEFAULT_THRESHOLDS.high)).toBe("high");
    expect(bandFor(DEFAULT_THRESHOLDS.medium)).toBe("medium");
    expect(bandFor(DEFAULT_THRESHOLDS.medium - 1)).toBe("low");
    expect(bandFor(50, { medium: 60, high: 80 })).toBe("low");
  });
});
