/**
 * Trains the learned part of the no-show model on the public
 * "Medical Appointment No Shows" dataset (Kaggle, 110k appointments, Brazil 2016).
 *
 *   npm run ml:train                       # reads .data/KaggleV2-May-2016.csv
 *   npm run ml:train -- path/to/file.csv
 *
 * Writes lib/ml-model.json (weights + metrics, used by the app) and
 * docs/model-card.md (what the model is, how well it does, and its limits).
 * The dataset itself is not committed; download it from Kaggle.
 *
 * Method: L2-regularised logistic regression fitted with Newton's method on
 * standardised features. Validation is temporal: the model learns from earlier
 * appointment days and is scored on the latest 20%, as it would be in use.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CORE_FEATURES, coreFeatures } from "../lib/ml-features";
import { scoreNoShow } from "./baseline-v1";
import { CLINIC_ADJUSTMENTS } from "../lib/ml";

const ROOT = process.cwd();
const csvPath = path.resolve(process.argv[2] ?? path.join(ROOT, ".data/KaggleV2-May-2016.csv"));
const MODEL_VERSION = "no-show-v2.0.0";
const TEST_SHARE = 0.2;
const L2 = 1.0;

// ---------------- Load ----------------

interface Row {
  patient: string;
  scheduled: string; // YYYY-MM-DD
  day: string; // appointment date
  weekday: number;
  lead: number;
  age: number;
  female: boolean;
  scholarship: boolean;
  sms: boolean;
  noShow: boolean;
  // filled from history
  priorRate: number;
  priorVisits: number;
}

const DAY_MS = 86_400_000;

function load(file: string): { rows: Row[]; dropped: number } {
  const lines = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(",");
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`Column "${name}" not found in ${file}`);
    return i;
  };
  const c = {
    patient: col("PatientId"),
    gender: col("Gender"),
    scheduled: col("ScheduledDay"),
    day: col("AppointmentDay"),
    age: col("Age"),
    scholarship: col("Scholarship"),
    sms: col("SMS_received"),
    noShow: col("No-show"),
  };
  const rows: Row[] = [];
  let dropped = 0;
  for (const line of lines.slice(1)) {
    const f = line.split(",");
    if (f.length !== header.length) {
      dropped++;
      continue;
    }
    const scheduled = f[c.scheduled].slice(0, 10);
    const day = f[c.day].slice(0, 10);
    const lead = Math.round((Date.parse(day) - Date.parse(scheduled)) / DAY_MS);
    const age = Number(f[c.age]);
    // Appointments "booked after they happened" and impossible ages are data errors.
    if (!(lead >= 0) || !(age >= 0 && age <= 115)) {
      dropped++;
      continue;
    }
    rows.push({
      patient: f[c.patient],
      scheduled,
      day,
      weekday: new Date(`${day}T00:00:00Z`).getUTCDay(),
      lead,
      age,
      female: f[c.gender] === "F",
      scholarship: f[c.scholarship] === "1",
      sms: f[c.sms] === "1",
      noShow: f[c.noShow] === "Yes",
      priorRate: 0,
      priorVisits: 0,
    });
  }
  return { rows, dropped };
}

/**
 * Patient history as the clinic would have known it when the appointment was
 * booked: only appointments that took place strictly before the booking date.
 */
function addHistory(rows: Row[]): void {
  const byPatient = new Map<string, Row[]>();
  for (const r of rows) {
    const list = byPatient.get(r.patient) ?? [];
    list.push(r);
    byPatient.set(r.patient, list);
  }
  for (const list of byPatient.values()) {
    for (const r of list) {
      let shows = 0;
      let misses = 0;
      for (const o of list) {
        if (o.day < r.scheduled) {
          if (o.noShow) misses++;
          else shows++;
        }
      }
      r.priorVisits = shows;
      r.priorRate = shows + misses ? misses / (shows + misses) : 0;
    }
  }
}

// ---------------- Feature sets ----------------

type FeatureSet = { name: string; features: string[]; vector: (r: Row) => number[] };

const core = (r: Row) => {
  const f = coreFeatures({ leadDays: r.lead, priorNoShowRate: r.priorRate, totalVisits: r.priorVisits });
  return CORE_FEATURES.map((k) => f[k]);
};

const FEATURE_SETS: FeatureSet[] = [
  { name: "core", features: [...CORE_FEATURES], vector: core },
  {
    name: "core + SMS received",
    features: [...CORE_FEATURES, "sms_received"],
    vector: (r) => [...core(r), r.sms ? 1 : 0],
  },
  {
    name: "core + demographics (age, gender, scholarship)",
    features: [...CORE_FEATURES, "age_under_18", "age_18_30", "age_over_60", "female", "scholarship"],
    vector: (r) => [
      ...core(r),
      r.age < 18 ? 1 : 0,
      r.age >= 18 && r.age < 30 ? 1 : 0,
      r.age >= 60 ? 1 : 0,
      r.female ? 1 : 0,
      r.scholarship ? 1 : 0,
    ],
  },
];

// ---------------- Logistic regression (Newton / IRLS) ----------------

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const k = M[r][i] / M[i][i];
      for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

interface Fitted {
  intercept: number;
  weights: number[]; // on raw (unstandardised) features
  means: number[];
}

function fit(X: number[][], y: number[]): Fitted {
  const d = X[0].length;
  const means = Array.from({ length: d }, (_, j) => X.reduce((s, x) => s + x[j], 0) / X.length);
  const stds = means.map((m, j) => Math.sqrt(X.reduce((s, x) => s + (x[j] - m) ** 2, 0) / X.length) || 1);
  const Z = X.map((x) => [1, ...x.map((v, j) => (v - means[j]) / stds[j])]);

  let w = new Array(d + 1).fill(0);
  for (let iter = 0; iter < 50; iter++) {
    const grad = new Array(d + 1).fill(0);
    const H = Array.from({ length: d + 1 }, () => new Array(d + 1).fill(0));
    for (let i = 0; i < Z.length; i++) {
      const z = Z[i];
      const p = sigmoid(z.reduce((s, v, j) => s + v * w[j], 0));
      const g = p - y[i];
      const h = p * (1 - p);
      for (let a = 0; a <= d; a++) {
        grad[a] += g * z[a];
        for (let b = a; b <= d; b++) H[a][b] += h * z[a] * z[b];
      }
    }
    for (let a = 0; a <= d; a++) {
      for (let b = 0; b < a; b++) H[a][b] = H[b][a];
      if (a > 0) {
        grad[a] += L2 * w[a]; // the intercept is not penalised
        H[a][a] += L2;
      }
    }
    const step = solve(H, grad);
    w = w.map((v, j) => v - step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }

  const weights = w.slice(1).map((v, j) => v / stds[j]);
  const intercept = w[0] - weights.reduce((s, v, j) => s + v * means[j], 0);
  return { intercept, weights, means };
}

const predict = (m: Fitted, x: number[]) => sigmoid(m.intercept + x.reduce((s, v, j) => s + v * m.weights[j], 0));

// ---------------- Metrics ----------------

interface Metrics {
  rocAuc: number;
  prAuc: number;
  brier: number;
  logLoss: number;
  ece: number;
  top20: { precision: number; recall: number; lift: number };
  calibration: { predicted: number; observed: number; count: number }[];
}

function rocAuc(p: number[], y: number[]): number {
  const order = p.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const ranks = new Array(p.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[order[k][1]] = avg;
    i = j + 1;
  }
  const pos = y.filter((v) => v === 1).length;
  const neg = y.length - pos;
  const sum = ranks.reduce((s, r, i) => s + (y[i] === 1 ? r : 0), 0);
  return (sum - (pos * (pos + 1)) / 2) / (pos * neg);
}

/** Average precision, with tied scores treated as one block. */
function prAuc(p: number[], y: number[]): number {
  const idx = p.map((_, i) => i).sort((a, b) => p[b] - p[a]);
  const pos = y.filter((v) => v === 1).length;
  let tp = 0;
  let seen = 0;
  let ap = 0;
  let prevRecall = 0;
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && p[idx[j + 1]] === p[idx[i]]) j++;
    for (let k = i; k <= j; k++) {
      tp += y[idx[k]];
      seen++;
    }
    const recall = tp / pos;
    ap += (recall - prevRecall) * (tp / seen);
    prevRecall = recall;
    i = j + 1;
  }
  return ap;
}

function evaluate(p: number[], y: number[]): Metrics {
  const n = p.length;
  const eps = 1e-12;
  const brier = p.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / n;
  const logLoss = -p.reduce((s, v, i) => s + (y[i] ? Math.log(v + eps) : Math.log(1 - v + eps)), 0) / n;

  const idx = p.map((_, i) => i).sort((a, b) => p[a] - p[b]);
  const calibration: Metrics["calibration"] = [];
  for (let b = 0; b < 10; b++) {
    const slice = idx.slice(Math.floor((b * n) / 10), Math.floor(((b + 1) * n) / 10));
    calibration.push({
      predicted: slice.reduce((s, i) => s + p[i], 0) / slice.length,
      observed: slice.reduce((s, i) => s + y[i], 0) / slice.length,
      count: slice.length,
    });
  }
  const ece = calibration.reduce((s, c) => s + (c.count / n) * Math.abs(c.predicted - c.observed), 0);

  const top = idx.slice(-Math.round(n * 0.2));
  const positives = y.reduce((s, v) => s + v, 0);
  const hits = top.reduce((s, i) => s + y[i], 0);
  const precision = hits / top.length;
  return {
    rocAuc: rocAuc(p, y),
    prAuc: prAuc(p, y),
    brier,
    logLoss,
    ece,
    top20: { precision, recall: hits / positives, lift: precision / (positives / n) },
    calibration,
  };
}

const quantile = (values: number[], q: number) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

// ---------------- Run ----------------

const { rows, dropped } = load(csvPath);
addHistory(rows);

const days = [...new Set(rows.map((r) => r.day))].sort();
const sortedDays = rows.map((r) => r.day).sort();
const cutDay = sortedDays[Math.floor(sortedDays.length * (1 - TEST_SHARE))];
const train = rows.filter((r) => r.day < cutDay);
const test = rows.filter((r) => r.day >= cutDay);
const yTrain: number[] = train.map((r) => (r.noShow ? 1 : 0));
const yTest: number[] = test.map((r) => (r.noShow ? 1 : 0));
const baseRate = yTrain.reduce((s, v) => s + v, 0) / yTrain.length;
const testRate = yTest.reduce((s, v) => s + v, 0) / yTest.length;

console.log(`Loaded ${rows.length} appointments (${dropped} invalid rows dropped) from ${days[0]} to ${days[days.length - 1]}`);
console.log(`Train: ${train.length} before ${cutDay} · Test: ${test.length} from ${cutDay} · no-show rate ${(testRate * 100).toFixed(1)}%`);

const results = FEATURE_SETS.map((set) => {
  const model = fit(train.map(set.vector), yTrain);
  const p = test.map((r) => predict(model, set.vector(r)));
  return { set, model, metrics: evaluate(p, yTest), p };
});

// Baselines on the same test appointments.
const constant = evaluate(test.map(() => baseRate), yTest);
const handSet = evaluate(
  test.map(
    (r) =>
      scoreNoShow({
        leadDays: r.lead,
        dayOfWeek: r.weekday,
        hour: 10,
        visitType: r.priorVisits === 0 ? "first" : "followup",
        channel: "whatsapp",
        reschedules: 0,
        priorNoShowRate: r.priorRate,
        totalVisits: r.priorVisits,
        daysSinceLastVisit: null,
        doctorNoShowRate: baseRate,
        confirmed: false,
        remindersSent: r.sms ? 1 : 0,
      }).score / 100
  ),
  yTest
);

const fmt = (m: Metrics) =>
  `ROC-AUC ${m.rocAuc.toFixed(3)}  PR-AUC ${m.prAuc.toFixed(3)}  Brier ${m.brier.toFixed(4)}  ECE ${(m.ece * 100).toFixed(1)}pt  top-20% precision ${(m.top20.precision * 100).toFixed(1)}% recall ${(m.top20.recall * 100).toFixed(1)}%`;
console.log(`\nconstant base rate          ${fmt(constant)}`);
console.log(`hand-set v1 model           ${fmt(handSet)}`);
for (const r of results) console.log(`${r.set.name.padEnd(28)}${fmt(r.metrics)}`);

const chosen = results[0];
console.log("\nChosen: core features");
chosen.set.features.forEach((f, j) => console.log(`  ${f.padEnd(20)} ${chosen.model.weights[j].toFixed(4)}`));
console.log(`  intercept            ${chosen.model.intercept.toFixed(4)}`);
for (const r of results.slice(1)) {
  console.log(`  ${r.set.name}: extra weights ${r.set.features.slice(CORE_FEATURES.length).map((f, j) => `${f}=${r.model.weights[CORE_FEATURES.length + j].toFixed(3)}`).join(", ")}`);
}

// Risk bands: "high" is the riskiest ~10% of appointments, "medium" the next ~20%.
const trainScores = train.map((r) => Math.round(predict(chosen.model, chosen.set.vector(r)) * 100));
const thresholds = { medium: quantile(trainScores, 0.7), high: quantile(trainScores, 0.9) };
console.log(`Thresholds from training scores: medium ${thresholds.medium}, high ${thresholds.high}`);

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const roundMetrics = (m: Metrics) => ({
  rocAuc: round(m.rocAuc),
  prAuc: round(m.prAuc),
  brier: round(m.brier),
  logLoss: round(m.logLoss),
  ece: round(m.ece),
  top20: { precision: round(m.top20.precision), recall: round(m.top20.recall), lift: round(m.top20.lift, 2) },
  calibration: m.calibration.map((c) => ({ predicted: round(c.predicted), observed: round(c.observed), count: c.count })),
});

const model = {
  version: MODEL_VERSION,
  trainedAt: new Date().toISOString().slice(0, 10),
  method: "L2-regularised logistic regression (Newton's method), temporal validation",
  dataset: {
    name: "Medical Appointment No Shows (Kaggle, Vitória, Brazil)",
    url: "https://www.kaggle.com/datasets/joniarroba/noshowappointments",
    appointments: rows.length,
    droppedRows: dropped,
    period: [days[0], days[days.length - 1]],
    train: train.length,
    test: test.length,
    testFrom: cutDay,
    trainNoShowRate: round(baseRate),
    testNoShowRate: round(testRate),
  },
  intercept: round(chosen.model.intercept, 6),
  features: chosen.set.features.map((name, j) => ({
    name,
    weight: round(chosen.model.weights[j], 6),
    mean: round(chosen.model.means[j], 6),
  })),
  thresholds,
  metrics: roundMetrics(chosen.metrics),
  baselines: { constant: roundMetrics(constant), handSetV1: roundMetrics(handSet) },
  experiments: results.slice(1).map((r) => ({
    name: r.set.name,
    metrics: roundMetrics(r.metrics),
    extraWeights: Object.fromEntries(
      r.set.features.slice(CORE_FEATURES.length).map((f, j) => [f, round(r.model.weights[CORE_FEATURES.length + j])])
    ),
  })),
};

writeFileSync(path.join(ROOT, "lib/ml-model.json"), `${JSON.stringify(model, null, 2)}\n`);
writeFileSync(path.join(ROOT, "docs/model-card.md"), modelCard());
console.log("\n✓ Wrote lib/ml-model.json and docs/model-card.md");

// ---------------- Model card ----------------

function modelCard(): string {
  const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
  const row = (name: string, m: Metrics) =>
    `| ${name} | ${m.rocAuc.toFixed(3)} | ${m.prAuc.toFixed(3)} | ${m.brier.toFixed(4)} | ${(m.ece * 100).toFixed(1)} pt | ${pct(m.top20.precision)} | ${pct(m.top20.recall)} |`;
  const demo = results.find((r) => r.set.name.includes("demographics"))!;
  const sms = results.find((r) => r.set.name.includes("SMS"))!;
  const m = chosen.metrics;
  const describe: Record<string, string> = {
    lead_log: "log(1 + days between booking and visit), capped at 180",
    same_day: "1 if booked for the same day",
    prior_no_show_rate: "share of the patient's finished appointments missed, known at booking time",
    prior_visits_log: "log(1 + attended appointments before the booking)",
    no_history: "1 if the patient has no finished appointment yet",
  };

  return `# Model card — ${MODEL_VERSION}

_Generated by \`npm run ml:train\` on ${model.trainedAt}. Do not edit by hand._

## What it does

Estimates the probability that a booked appointment ends as a no-show, so reception can
call, remind or line up a waitlist backup for the riskiest appointments first. It ranks
and explains; it never blocks a booking, and staff make every decision.

## Data

[${model.dataset.name}](${model.dataset.url}): ${rows.length.toLocaleString("en")} appointments
at public clinics, ${days[0]} to ${days[days.length - 1]} (${dropped} invalid rows dropped:
booked after the visit, or impossible ages). The dataset is not redistributed with this repository.

**Validation is temporal**, as the model would be used: it learns from appointments before
${cutDay} (${train.length.toLocaleString("en")}, no-show rate ${pct(baseRate)}) and is tested on
the ${test.length.toLocaleString("en")} appointments from ${cutDay} on (no-show rate ${pct(testRate)}).
Patient history only counts visits that happened **before the booking date**, so nothing the
clinic could not have known at booking time leaks into the features.

## Model

${model.method}. L2 penalty ${L2} on standardised features; the intercept is not penalised.

| Feature | Meaning | Weight |
|---|---|---|
${chosen.set.features.map((f, j) => `| \`${f}\` | ${describe[f] ?? ""} | ${chosen.model.weights[j].toFixed(3)} |`).join("\n")}

Same-day bookings are by far the safest; risk grows with lead time and with a patient's past
no-shows. In the app each factor is explained in Arabic as the percentage points it adds or removes.

### Clinic adjustments (assumptions, not learned)

The public data has no confirmations, reschedules or appointment times, so these log-odds
shifts are set by hand and kept modest. They should be re-estimated from the clinic's own outcomes.

| Signal | Shift |
|---|---|
| Patient confirmed | ${CLINIC_ADJUSTMENTS.confirmed} |
| Each reschedule (up to ${CLINIC_ADJUSTMENTS.maxReschedules}) | +${CLINIC_ADJUSTMENTS.perReschedule} |
| Appointment at ${CLINIC_ADJUSTMENTS.eveningFromHour}:00 or later | +${CLINIC_ADJUSTMENTS.evening} |

## Results (test period)

| Model | ROC-AUC | PR-AUC | Brier | Calibration error | Precision, top 20% | Recall, top 20% |
|---|---|---|---|---|---|---|
${row("Constant (base rate)", constant)}
${row("v1, hand-set weights", handSet)}
${row(`**${MODEL_VERSION}**`, m)}

Calling the riskiest 20% of appointments reaches ${pct(m.top20.recall, 0)} of all no-shows, with
${pct(m.top20.precision, 0)} of those calls going to patients who would have missed (${m.top20.lift.toFixed(2)}× the base rate).
v1 ranked almost as well but its probabilities were far off (it said ~80% where ~30% happened);
v2's stated risk matches observed rates to within ${(m.ece * 100).toFixed(1)} points on average.

Calibration by decile of predicted risk:

| Predicted | Observed | Appointments |
|---|---|---|
${m.calibration.map((c) => `| ${pct(c.predicted)} | ${pct(c.observed)} | ${c.count} |`).join("\n")}

The top deciles over-predict a little: the no-show rate fell from ${pct(baseRate)} to ${pct(testRate)} between the periods.

### Signals left out, and what that costs

| Variant | ROC-AUC | PR-AUC | Precision, top 20% | Why it is not used |
|---|---|---|---|---|
| Demographics (age, gender, social-benefit status) | ${demo.metrics.rocAuc.toFixed(3)} | ${demo.metrics.prAuc.toFixed(3)} | ${pct(demo.metrics.top20.precision)} | Scoring people by who they are rather than by their booking and history raises fairness concerns and conflicts with data minimisation. The gain is real but small. |
| SMS reminder received | ${sms.metrics.rocAuc.toFixed(3)} | ${sms.metrics.prAuc.toFixed(3)} | ${pct(sms.metrics.top20.precision)} | Reminders were not sent at random in the data, so the weight (${sms.model.weights[CORE_FEATURES.length].toFixed(2)}) is not a reliable reminder effect. |

Day of week was also left out: the data is from a Monday-to-Saturday week in Brazil, while
Egyptian clinics work Saturday to Thursday.

## Limitations

- The training data comes from Brazilian public clinics in 2016 and spans only six weeks of
  visits, so patient histories are short. Performance at an Egyptian private clinic will differ
  and must be measured on its own data before the scores are relied on.
- A ROC-AUC of ${m.rocAuc.toFixed(2)} means the ranking is useful for prioritising calls, not for
  judging an individual patient.
- Risk bands are relative: "high" is the riskiest ~10% of training appointments
  (score ≥ ${thresholds.high}%), "medium" the next ~20% (≥ ${thresholds.medium}%). Admins can change them in Settings.
- Not a medical device; no diagnoses or clinical data are used.
`;
}
