/**
 * Each integration test file gets its own fresh PostgreSQL database (PGlite in a
 * temp folder), migrated and seeded with the demo data on first use, and deleted
 * when the file is done. The data layer reads DATABASE_URL lazily, so setting it
 * here, before any query runs, is enough.
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { getDoctor, listSlots } from "@/lib/queries";
import { addDays, todayStr } from "@/lib/time";

/** Gives the calling test file its own database, removed afterwards. */
export function useTestDatabase() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "smartclinic-test-"));
  process.env.DATABASE_URL = `pglite:${dir}`;
  delete process.env.DEMO_MODE;

  afterAll(async () => {
    const g = globalThis as unknown as { __scDb?: Promise<{ $client?: { close?: () => Promise<void> } }> };
    const db = await g.__scDb?.catch(() => undefined);
    await db?.$client?.close?.();
    g.__scDb = undefined;
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
}

/** The first free slot for a doctor (and patient) at least `fromDays` days ahead. */
export async function freeSlot(doctorId: string, patientId: string, fromDays = 2) {
  const doctor = (await getDoctor(doctorId))!;
  for (let i = fromDays; i < fromDays + 30; i++) {
    const date = addDays(todayStr(), i);
    const slot = (await listSlots(doctor, date, patientId)).find((s) => s.available);
    if (slot) return { date, time: slot.time };
  }
  throw new Error(`No free slot for ${doctorId}`);
}
