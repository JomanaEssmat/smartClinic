# SmartClinic — سمارت كلينيك

[![CI](https://github.com/JomanaEssmat/smartClinic/actions/workflows/ci.yml/badge.svg)](https://github.com/JomanaEssmat/smartClinic/actions/workflows/ci.yml)

**Arabic-first clinic management with no-show risk prediction.**

Every missed appointment is a doctor's idle time, lost revenue, and a slot another patient needed. SmartClinic flags the appointments most likely to be missed, explains why in plain language, and suggests a supportive action (a reminder, a confirmation call, or a backup from the waitlist) before the slot is lost.

**Live:** https://smart-clinic-flame.vercel.app — sign in with one click as any of the four roles on the login page.

## Highlights

- **Double booking is impossible, not just unlikely.** PostgreSQL exclusion constraints reject overlapping appointments even under concurrency or if the API is bypassed; a test fires six simultaneous bookings at one slot and exactly one succeeds.
- **A no-show model trained on 110k real appointments**, implemented from scratch in TypeScript, validated on later appointments it never saw, calibrated (stated risk within 2.6 points of reality), documented in a [model card](docs/model-card.md), with age and gender deliberately left out.
- **Patients confirm or cancel from a WhatsApp link**, without an account or a paid messaging API; the link token is stored only as a hash and expires at the appointment.
- **Security from the start:** scrypt passwords, revocable database sessions, login rate limiting, CSRF protection, role checks in every API route and a full audit log.
- **Tested at three levels** (unit, integration on real PostgreSQL, end-to-end in a browser) and run in CI on every push.

![Login](docs/screenshots/login.png)

---

## Features

| Area | What it does |
|---|---|
| **Daily board** | Today's appointments per doctor, live counters (booked / arrived / no-show / remaining), a "needs follow-up now" panel, and the waitlist. |
| **Booking** | Side-drawer flow: patient → doctor → available slots → visit type. Conflicting slots are disabled, and the patient's risk score is shown before confirming. |
| **Calendar** | Day and week views per doctor, with rescheduling and status changes (booked → confirmed → arrived → in consultation → completed / no-show / cancelled). |
| **Patients** | Fast search, attendance history, profile editing, contact and analysis consent, and masked phone numbers (`012****042`). |
| **Risk center** | Upcoming appointments ranked by no-show risk, with the main reason and a one-click action: call, send reminder, add to waitlist, confirm. |
| **Patient reminders** | "Send reminder" opens WhatsApp (or the SMS app) with the clinic's template already filled in, from the clinic's own number — no paid messaging API. The message carries a private link where the patient confirms or cancels in one tap, without an account; the action lands in the audit log as the patient. |
| **Waitlist** | When a future appointment is cancelled, the best waiting patient for that doctor (closest preferred date, then first come) is offered the freed slot, and booked in one click. |
| **Doctors** | Add and edit doctors, visit length, daily limit and weekly working hours per day; changes apply to new bookings only. |
| **Analytics** | KPIs (no-show rate, slot utilization, average wait, confirmation rate), daily trend, day × hour no-show heatmap, per-doctor utilization, business insights, and CSV export. |
| **Settings** | User accounts (create, change role, reset password, deactivate), WhatsApp/SMS message templates, risk thresholds, and a full audit log. Every user can change their own password. |

![Today board](docs/screenshots/today-board.png)

<p align="center">
  <img src="docs/screenshots/reminder.png" width="68%" alt="Reminder ready to send on WhatsApp, with the patient's private link">
  <img src="docs/screenshots/patient-link.png" width="24%" alt="The patient's confirm or cancel page on a phone">
</p>
<p align="center"><sub>Reception sends a reminder in one tap; the patient confirms or cancels from their phone.</sub></p>

## Roles

Access is enforced in the API routes, not only hidden in the UI.

| Role | Account | Can access |
|---|---|---|
| Admin | `admin@smartclinic.ai` | Everything, including users, roles and the audit log |
| Clinic manager | `manager@smartclinic.ai` | Analytics, reports, risk center, settings |
| Reception | `reception@smartclinic.ai` | Patients, booking, daily board, risk actions — no sensitive analytics |
| Doctor | `doctor@smartclinic.ai` | Their own schedule and patients only; opening another doctor's patient is denied and logged |

## How the risk score works

Each appointment gets a no-show probability (0–100%) and a band (low / medium / high) when it is booked, and again when it is rescheduled or confirmed.

**The model is trained on real data.** A logistic regression learned from 110,521 appointments (110,527 minus 6 invalid rows) of the public [*Medical Appointment No Shows*](https://www.kaggle.com/datasets/joniarroba/noshowappointments) dataset, validated on the most recent 20% of appointments, which it never saw in training (`npm run ml:train`, [`scripts/train-model.ts`](scripts/train-model.ts), written from scratch in TypeScript: Newton's method, ROC/PR-AUC, calibration). It uses only signals a clinic has for every booking: **lead time** and the patient's **attendance history as known at booking time**. Three clinic signals the public data lacks (confirmation, reschedules, evening slots) are added as small, documented hand-set adjustments.

| On held-out appointments | ROC-AUC | PR-AUC | Calibration error | Riskiest 20% catch |
|---|---|---|---|---|
| No model (base rate) | 0.50 | 0.19 | — | 21% of no-shows |
| v1, hand-set weights | 0.67 | 0.28 | 22 pt | 32% |
| **v2, trained** | **0.70** | **0.29** | **2.6 pt** | **33%** |

The main gain is honesty: v1 said "80%" where 30% happened; v2's percentages match observed rates. Age, gender and social-benefit status would add ~0.02 PR-AUC but are deliberately left out. The [model card](docs/model-card.md) has the data, weights, calibration table, the cost of each excluded signal, and the limitations (Brazilian public-clinic data from 2016: it must be re-measured on a clinic's own outcomes).

Every factor is shown to staff as a plain-language reason with the percentage points it adds (for example, "booked 21 days ahead +21 · rescheduled twice +12"). Every stored score carries its model version, and the bands are configurable in Settings.

Actions are always supportive, never punitive: the system never refuses a booking because of a high score, and the final decision stays with staff.

![Risk center](docs/screenshots/risk-center.png)

![Model metrics and risk bands in Settings](docs/screenshots/model-settings.png)

## Privacy

Health data is sensitive, so the app was designed in line with the principles of Egypt's Personal Data Protection Law (No. 151 of 2020). It is **not** certified, and real-world use would need a legal review.

- **Data minimization:** the risk model uses no diagnoses, medical details, age, gender or social status, only booking timing and attendance history.
- **Explicit, opt-in consent** is recorded separately for contact (WhatsApp/SMS) and for analysis; nothing is assumed at registration, and reminders are blocked without contact consent.
- **Masked phone numbers** in the interface.
- **Audit log** of logins, patient-file views, bookings, status changes and settings changes.
- **No real patient data:** the hosted instance runs on fictional sample records (see [Sample data](#sample-data)).

![Analytics dashboard](docs/screenshots/dashboard.png)

## Tech stack

- **Next.js 16** (App Router, server components, route handlers) and **React 19**
- **TypeScript** (strict)
- **PostgreSQL** with **Drizzle ORM** and versioned SQL migrations ([Neon](https://neon.tech) in production, [PGlite](https://pglite.dev) for zero-setup local development)
- **Zod** for validating every API input
- **Tailwind CSS 4**, with the Cairo font and a full RTL layout
- **Recharts** for charts, **lucide-react** for icons
- Server-side sessions stored in PostgreSQL, scrypt password hashing
- **Vitest** (unit + integration against real PostgreSQL), **Playwright** (end-to-end), **GitHub Actions** CI

## Security

- **Passwords** are hashed with scrypt and a per-user random salt. Hashes from the first version are upgraded automatically at the next successful login.
- **Sessions** live in the database: the cookie holds a random 256-bit token and only its SHA-256 hash is stored. Sessions expire after 8 hours, logging out deletes the session, and deactivating a user ends all their sessions.
- **Login rate limiting:** 5 failed attempts for an account from one IP, or 30 from one IP, lock further attempts for 15 minutes. Unknown emails take as long to reject as wrong passwords, so the response time does not reveal which accounts exist.
- **CSRF:** `proxy.ts` rejects state-changing API requests whose `Origin` is another site; cookies are `HttpOnly`, `SameSite=Lax` and `Secure` in production.
- **Account changes end sessions:** resetting a user's password or deactivating them signs them out everywhere; changing your own password signs out every other device.
- **Patient links** carry a random 192-bit token; only its SHA-256 hash is stored, the link stops working when the appointment starts, it can only confirm or cancel that one appointment, and the page is `noindex` with no referrer.
- **Least privilege** checked in every route handler, not only in the UI; only admins manage users and roles. On the public instance, the four shared role accounts cannot have their password, role or status changed.
- **Security headers:** `X-Frame-Options: DENY`, `nosniff`, HSTS, a strict referrer policy.
- **Input validation** with Zod on every API route, and CSV export cells are escaped against formula injection.

## Data integrity

The database enforces the rules that matter, so a bug or a race in application code cannot break them:

- **No double booking, even under concurrency.** Two PostgreSQL exclusion constraints reject any active appointment that overlaps another one for the same doctor or the same patient ([`drizzle/0001_booking_constraints.sql`](drizzle/0001_booking_constraints.sql)). The API also checks first to give a friendly message, but the constraint is the guarantee: six simultaneous requests for the same slot produce exactly one booking.
- **Foreign keys, enums and CHECK constraints** on every table: an appointment cannot point to a missing patient, a status or role cannot be misspelled, an appointment cannot end before it starts, a doctor account must be linked to a doctor profile.
- **Patient statistics are computed, not stored.** No-show rate, visit count and last visit are derived from the appointments table on every read, so they can never drift out of date.
- **Booking rules** ([`lib/rules.ts`](lib/rules.ts)): a slot must be on the doctor's working day, inside working hours, on the slot grid, not in the past and at most 180 days ahead.
- **Status workflow:** only valid transitions are accepted (for example, a no-show cannot be recorded before the appointment time, and a completed visit is final). The UI offers only the transitions the server allows.
- **Time zones:** appointment times are stored as clinic wall-clock time (`timestamp`, Africa/Cairo), because a 10:00 appointment must stay at 10:00 even if DST rules change; event times (`created_at`) are absolute instants (`timestamptz`).

## Running locally

Requires **Node.js 22 or later**. No database installation is needed.

```bash
git clone https://github.com/JomanaEssmat/smartClinic.git
cd smartClinic
npm install
npm run dev
```

Open http://localhost:3000. On the first request, a local PostgreSQL database (PGlite) is created in `.data/pglite`, migrated and filled with sample data. Your bookings persist between restarts.

| Command | What it does |
|---|---|
| `npm run db:seed` | Replace all data with a fresh sample dataset. Stop `npm run dev` first when using the local database. |
| `npm run db:migrate` | Apply pending migrations (needed for a real PostgreSQL database). |
| `npm run db:generate` | Create a new migration after changing [`lib/db/schema.ts`](lib/db/schema.ts). |
| `npm run db:studio` | Browse a PostgreSQL database in Drizzle Studio. |
| `npm run typecheck` | Type-check the project. |
| `npm test` | Unit and integration tests (see [Testing](#testing)). |
| `npm run test:e2e` | End-to-end tests in a real browser; run `npm run build` first. |
| `npm run ml:train` | Retrain the risk model from `.data/KaggleV2-May-2016.csv` (download it from Kaggle) and regenerate the model card. |
| `node scripts/screenshots.mjs` | Regenerate the README screenshots (instructions at the top of the file). |

### Environment variables

Copy [`.env.example`](.env.example) to `.env.local` (never committed).

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | local PGlite in `.data/pglite` | `postgresql://...` for a real database (required in production). |
| `DEMO_MODE` | off | `true` only for the public instance: regenerates the sample appointments once per clinic day and protects the shared role accounts. Never set it for a real clinic. |
| `APP_URL` | the address in use | Public address put in patient confirm/cancel links, e.g. `https://clinic.example.com`. |

## Testing

| Layer | Tool | What it covers |
|---|---|---|
| Unit ([`tests/unit`](tests/unit)) | Vitest | Booking and status rules, date arithmetic across midnight and DST, input validation (Arabic digits, phone formats, schedules), the risk model (matches the trained weights, monotonic in lead time and history, confirmation lowers risk, demographics ignored), password hashing and legacy upgrade, message templates. |
| Integration ([`tests/integration`](tests/integration)) | Vitest + PGlite | The real data layer on a fresh, migrated PostgreSQL per file: six simultaneous bookings for one slot produce exactly one; the exclusion constraints reject overlaps even when the API is bypassed, while back-to-back slots are allowed; foreign keys and CHECKs; the status workflow and cancellation freeing a slot; rescheduling; reminder links (only the token hash is stored, links expire, the patient's action is audited); the waitlist offer and booking. |
| End-to-end ([`e2e`](e2e)) | Playwright | A production build in Chromium: login and logout, role-protected pages, CSRF rejection, booking through the drawer, status changes, a patient confirming from their reminder link in a signed-out browser, an admin creating an account that can then sign in. |

[GitHub Actions](.github/workflows/ci.yml) runs the type check, all tests, a check that every schema change has a migration, the production build and the end-to-end suite on every push and pull request.

## Deploying (Vercel + Neon)

1. Create a PostgreSQL database on [Neon](https://neon.tech) and copy its **pooled** connection string.
2. In the Vercel project settings, set `DATABASE_URL` and, for a public instance, `DEMO_MODE=true`.
3. Push to `main`. Vercel runs `npm run db:migrate && npm run build` ([`vercel.json`](vercel.json)), so new migrations are applied on every deploy.
4. To start with sample data, load it once from your machine (PowerShell):
   ```powershell
   $env:DATABASE_URL="postgresql://..."
   npm run db:seed -- --yes
   ```

## Project structure

```
app/
  (app)/          Signed-in pages: today, appointments, patients, doctors, risk, dashboard, settings
  api/            Route handlers: auth, users, doctors, appointments, patients, waitlist, risk actions,
                  settings, CSV export, scoring, public patient links
  c/[token]/      Public page where a patient confirms or cancels from a reminder
  login/          Login page
components/
  app/            Feature components (booking drawer, appointment card, charts, app shell, ...)
  ui/             Design-system primitives (button, card, dialog, drawer, tabs, toast, risk badge, ...)
drizzle/          SQL migrations (generated, plus hand-written constraints)
lib/
  db/schema.ts    Tables, enums, indexes and constraints
  db/index.ts     Connection (PostgreSQL or PGlite) and daily sample-data refresh
  queries.ts      Data access, booking, dashboard aggregations
  rules.ts        Booking and status-transition rules (pure, shared with the UI)
  validation.ts   Zod schemas for every API input
  ml.ts           No-show risk scoring and explanations (weights in ml-model.json)
  ml-features.ts  Features shared by training and scoring
  messaging.ts    WhatsApp/SMS reminder messages
  seed.ts         Sample-data generator
  auth.ts         Sessions and role permissions
scripts/          db:migrate, db:seed, ml:train, e2e server
tests/            Vitest unit and integration tests
e2e/              Playwright end-to-end tests
docs/             Model card and screenshots
```

## Sample data

The patients, doctors and appointments you see are fictional sample records; no real patient data is stored. In a local database they are loaded once and your changes are kept. The public instance runs with `DEMO_MODE=true`, which regenerates the appointments once per clinic day so the boards always show a realistic "today".

## Roadmap

- Retrain the risk model on a clinic's own outcomes once enough have accumulated, and re-estimate the hand-set adjustments
- Automatic reminder sending through the WhatsApp Business API (today: one tap by reception)
- Duplicate-patient detection
- English interface toggle
