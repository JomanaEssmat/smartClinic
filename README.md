# SmartClinic — سمارت كلينيك

**Arabic-first clinic management with no-show risk prediction.**

Every missed appointment is a doctor's idle time, lost revenue, and a slot another patient needed. SmartClinic flags the appointments most likely to be missed, explains why in plain language, and suggests a supportive action (a reminder, a confirmation call, or a backup from the waitlist) before the slot is lost.

**Live demo:** https://smart-clinic-flame.vercel.app — use the one-click role buttons on the login page (password for every demo account: `demo1234`).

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

## Roles

Access is enforced in the API routes, not only hidden in the UI.

| Role | Demo account | Can access |
|---|---|---|
| Admin | `admin@smartclinic.ai` | Everything, including users, roles and the audit log |
| Clinic manager | `manager@smartclinic.ai` | Analytics, reports, risk center, settings |
| Reception | `reception@smartclinic.ai` | Patients, booking, daily board, risk actions — no sensitive analytics |
| Doctor | `doctor@smartclinic.ai` | Their own schedule and patients only; opening another doctor's patient is denied and logged |

## How the risk score works

Each appointment gets a score from 0 to 100% and a band (low / medium / high) when it is booked, and again when it is rescheduled or confirmed. The score combines:

- **Appointment:** lead time, day of week, hour, visit type (first visit or follow-up), booking channel, number of reschedules
- **Patient history:** previous no-show rate, total visits, days since last visit
- **Context:** the doctor's average no-show rate
- **Engagement:** whether the patient confirmed, and how many reminders were sent

The model is a **logistic scoring function with hand-set weights** (`lib/ml.ts`), not a model trained on real clinic data. This keeps every score explainable: each factor's contribution is shown to the user as a plain-language reason (for example, "booked 24 days ahead + missed twice before"). Every stored score carries a model version, and thresholds are configurable in Settings.

Actions are always supportive, never punitive: the system never refuses a booking because of a high score, and the final decision stays with staff.

![Risk center](docs/screenshots/risk-center.png)

## Privacy

Health data is sensitive, so the app was designed in line with the principles of Egypt's Personal Data Protection Law (No. 151 of 2020). It is **not** certified, and real-world use would need a legal review.

- **Data minimization:** the risk model uses no diagnoses or medical details.
- **Explicit, opt-in consent** is recorded separately for contact (WhatsApp/SMS) and for analysis; nothing is assumed at registration, and reminders are blocked without contact consent.
- **Masked phone numbers** in the interface.
- **Audit log** of logins, patient-file views, bookings, status changes and settings changes.
- **Synthetic data only:** every patient, doctor and appointment in the demo is generated.

![Analytics dashboard](docs/screenshots/dashboard.png)

## Tech stack

- **Next.js 16** (App Router, server components, route handlers) and **React 19**
- **TypeScript** (strict)
- **PostgreSQL** with **Drizzle ORM** and versioned SQL migrations ([Neon](https://neon.tech) in production, [PGlite](https://pglite.dev) for zero-setup local development)
- **Zod** for validating every API input
- **Tailwind CSS 4**, with the Cairo font and a full RTL layout
- **Recharts** for charts, **lucide-react** for icons
- Server-side sessions stored in PostgreSQL, scrypt password hashing

## Security

- **Passwords** are hashed with scrypt and a per-user random salt. Hashes from the first version are upgraded automatically at the next successful login.
- **Sessions** live in the database: the cookie holds a random 256-bit token and only its SHA-256 hash is stored. Sessions expire after 8 hours, logging out deletes the session, and deactivating a user ends all their sessions.
- **Login rate limiting:** 5 failed attempts for an account from one IP, or 30 from one IP, lock further attempts for 15 minutes. Unknown emails take as long to reject as wrong passwords, so the response time does not reveal which accounts exist.
- **CSRF:** `proxy.ts` rejects state-changing API requests whose `Origin` is another site; cookies are `HttpOnly`, `SameSite=Lax` and `Secure` in production.
- **Account changes end sessions:** resetting a user's password or deactivating them signs them out everywhere; changing your own password signs out every other device.
- **Patient links** carry a random 192-bit token; only its SHA-256 hash is stored, the link stops working when the appointment starts, it can only confirm or cancel that one appointment, and the page is `noindex` with no referrer.
- **Least privilege** checked in every route handler, not only in the UI; only admins manage users and roles. On the public demo, the four shared demo accounts cannot have their password, role or status changed.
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

Requires **Node.js 20.9 or later**. No database installation is needed.

```bash
git clone https://github.com/JomanaEssmat/smartClinic.git
cd smartClinic
npm install
npm run dev
```

Open http://localhost:3000. On the first request, a local PostgreSQL database (PGlite) is created in `.data/pglite`, migrated and filled with demo data. Your bookings persist between restarts.

| Command | What it does |
|---|---|
| `npm run db:seed` | Replace all data with a fresh demo dataset. Stop `npm run dev` first when using the local database. |
| `npm run db:migrate` | Apply pending migrations (needed for a real PostgreSQL database). |
| `npm run db:generate` | Create a new migration after changing [`lib/db/schema.ts`](lib/db/schema.ts). |
| `npm run db:studio` | Browse a PostgreSQL database in Drizzle Studio. |
| `npm run typecheck` | Type-check the project. |

### Environment variables

Copy [`.env.example`](.env.example) to `.env.local` (never committed).

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | local PGlite in `.data/pglite` | `postgresql://...` for a real database (required in production). |
| `DEMO_MODE` | off | `true` only for the public demo: regenerates the synthetic appointments once per clinic day. Never set it for a real clinic. |
| `APP_URL` | the address in use | Public address put in patient confirm/cancel links, e.g. `https://clinic.example.com`. |

## Deploying (Vercel + Neon)

1. Create a PostgreSQL database on [Neon](https://neon.tech) and copy its **pooled** connection string.
2. In the Vercel project settings, set `DATABASE_URL` and, for the public demo, `DEMO_MODE=true`.
3. Push to `main`. Vercel runs `npm run db:migrate && npm run build` ([`vercel.json`](vercel.json)), so new migrations are applied on every deploy.
4. For a demo, load the demo data once from your machine (PowerShell):
   ```powershell
   $env:DATABASE_URL="postgresql://..."
   npm run db:seed -- --yes
   ```

## Project structure

```
app/
  (app)/          Signed-in pages: today, appointments, patients, doctors, risk, dashboard, settings
  api/            Route handlers: auth, appointments, patients, risk actions, settings, CSV export, scoring
  login/          Login page
components/
  app/            Feature components (booking drawer, appointment card, charts, app shell, ...)
  ui/             Design-system primitives (button, card, dialog, drawer, tabs, toast, risk badge, ...)
drizzle/          SQL migrations (generated, plus hand-written constraints)
lib/
  db/schema.ts    Tables, enums, indexes and constraints
  db/index.ts     Connection (PostgreSQL or PGlite) and demo-mode refresh
  queries.ts      Data access, booking, dashboard aggregations
  rules.ts        Booking and status-transition rules (pure, shared with the UI)
  validation.ts   Zod schemas for every API input
  ml.ts           No-show risk scoring and explanations
  seed.ts         Synthetic demo-data generator
  auth.ts         Sessions and role permissions
scripts/          db:migrate and db:seed
```

## Demo data

Every patient, doctor and appointment is synthetic. In a local database the demo is loaded once and your changes are kept. The public demo runs with `DEMO_MODE=true`, which regenerates the appointments once per clinic day so the boards always show a realistic "today".

## Roadmap

- Train the risk model on the public *Medical Appointment No Shows* dataset plus synthetic data, and report PR-AUC, recall at top-k and calibration
- Automatic reminder sending through the WhatsApp Business API (today: one tap by reception)
- Duplicate-patient detection
- Automated tests (unit and end-to-end) and CI
- English interface toggle
