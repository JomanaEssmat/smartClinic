import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { seedIfEmpty } from "./seed";

type DB = DatabaseSync;

const globalForDb = globalThis as unknown as { __smartclinicDb?: DB };

export function getDb(): DB {
  if (globalForDb.__smartclinicDb) return globalForDb.__smartclinicDb;

  const url = process.env.DATABASE_URL || "file:./db/custom.db";
  let abs = path.resolve(process.cwd(), url.replace(/^file:/, ""));
  // Serverless hosts (Vercel) only allow writes under /tmp. The demo DB is
  // regenerated on startup, so an ephemeral location is fine there.
  if (process.env.VERCEL && !abs.startsWith("/tmp/")) {
    abs = "/tmp/smartclinic/custom.db";
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });

  const db = new DatabaseSync(abs);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  initSchema(db);
  seedIfEmpty(db);

  globalForDb.__smartclinicDb = db;
  return db;
}

export function initSchema(db: DB): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      doctor_id TEXT,
      branch_id TEXT NOT NULL DEFAULT 'b1',
      avatar_color TEXT NOT NULL DEFAULT '#0F766E'
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      specialty TEXT NOT NULL,
      room TEXT NOT NULL,
      branch_id TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      color TEXT NOT NULL,
      max_per_day INTEGER NOT NULL DEFAULT 28,
      schedule TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      national_id TEXT NOT NULL DEFAULT '',
      birth_year INTEGER NOT NULL DEFAULT 1990,
      gender TEXT NOT NULL DEFAULT 'male',
      channel_pref TEXT NOT NULL DEFAULT 'whatsapp',
      consent_contact INTEGER NOT NULL DEFAULT 1,
      consent_analysis INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      no_show_rate REAL NOT NULL DEFAULT 0,
      total_visits INTEGER NOT NULL DEFAULT 0,
      last_visit TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      branch_id TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'booked',
      visit_type TEXT NOT NULL DEFAULT 'followup',
      channel TEXT NOT NULL DEFAULT 'whatsapp',
      risk_score REAL NOT NULL DEFAULT 0,
      risk_band TEXT NOT NULL DEFAULT 'low',
      risk_factors TEXT NOT NULL DEFAULT '[]',
      model_version TEXT NOT NULL DEFAULT 'no-show-v1.3.0',
      lead_days INTEGER NOT NULL DEFAULT 0,
      reschedules INTEGER NOT NULL DEFAULT 0,
      reminders_sent INTEGER NOT NULL DEFAULT 0,
      confirmed INTEGER NOT NULL DEFAULT 0,
      wait_minutes INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS waitlist (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      preferred_date TEXT NOT NULL,
      preferred_time TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'waiting',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      appointment_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'sent',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_appt_start ON appointments(start_time);
    CREATE INDEX IF NOT EXISTS idx_appt_doctor ON appointments(doctor_id, start_time);
    CREATE INDEX IF NOT EXISTS idx_appt_patient ON appointments(patient_id);
    CREATE INDEX IF NOT EXISTS idx_waitlist_status ON waitlist(status);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
  `);
}

export function all<T = Record<string, unknown>>(db: DB, sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...(params as SQLInputValue[])) as T[];
}

export function one<T = Record<string, unknown>>(db: DB, sql: string, ...params: unknown[]): T | null {
  return (db.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined) ?? null;
}

export function run(db: DB, sql: string, ...params: unknown[]): void {
  db.prepare(sql).run(...(params as SQLInputValue[]));
}

export function getSetting<T>(db: DB, key: string, fallback: T): T {
  const row = one<{ value: string }>(db, "SELECT value FROM settings WHERE key = ?", key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(db: DB, key: string, value: unknown): void {
  run(
    db,
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    JSON.stringify(value)
  );
}
