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
| **Patients** | Fast search, attendance history, contact and analysis consent, and masked phone numbers (`012****042`). |
| **Risk center** | Upcoming appointments ranked by no-show risk, with the main reason and a one-click action: call, send reminder, add to waitlist, confirm. |
| **Analytics** | KPIs (no-show rate, slot utilization, average wait, confirmation rate), daily trend, day × hour no-show heatmap, per-doctor utilization, business insights, and CSV export. |
| **Settings** | Users and roles, WhatsApp/SMS message templates, risk thresholds, and a full audit log. |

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
- **Explicit consent** is recorded separately for contact (WhatsApp/SMS) and for analysis; reminders are blocked without contact consent.
- **Masked phone numbers** in the interface.
- **Audit log** of logins, patient-file views, bookings, status changes and settings changes.
- **Synthetic data only:** every patient, doctor and appointment in the demo is generated.

![Analytics dashboard](docs/screenshots/dashboard.png)

## Tech stack

- **Next.js 16** (App Router, server components, route handlers) and **React 19**
- **TypeScript**
- **Tailwind CSS 4**, with the Cairo font and a full RTL layout
- **SQLite** through Node's built-in `node:sqlite` (no ORM, no external database)
- **Recharts** for charts, **lucide-react** for icons
- Cookie sessions signed with HMAC-SHA256

## Running locally

Requires **Node.js 22.13 or later** (Node 24 recommended) for `node:sqlite`.

```bash
git clone https://github.com/JomanaEssmat/smartClinic.git
cd smartClinic
npm install
npm run dev
```

Open http://localhost:3000. The database is created and filled with demo data on the first request.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `file:./db/custom.db` | SQLite file path. On Vercel the app always uses `/tmp`, because that is the only writable folder. |
| `SESSION_SECRET` | built-in demo value | Secret used to sign session cookies. **Set your own value in any deployment.** |

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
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
lib/
  db.ts           SQLite connection and schema
  seed.ts         Synthetic demo-data generator
  queries.ts      Data access, booking rules, dashboard aggregations
  ml.ts           No-show risk scoring and explanations
  auth.ts         Sessions and role permissions
```

## Demo data

The demo regenerates its appointments each day so the boards always show a realistic "today". Bookings you make in the demo are therefore reset the next day. On Vercel, the database also resets whenever the server restarts.

## Roadmap

- Train the risk model on the public *Medical Appointment No Shows* dataset plus synthetic data, and report PR-AUC, recall at top-k and calibration
- Stronger authentication: salted password hashing (scrypt), expiring sessions, lockout after failed attempts
- Automatic offer of cancelled slots to the waitlist
- Duplicate-patient detection
- English interface toggle
- One-click WhatsApp confirm/reschedule links
- Persistent hosted database (for example Turso or PostgreSQL)
