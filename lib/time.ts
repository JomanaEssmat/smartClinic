const CAIRO_TZ = "Africa/Cairo";

export function toCairoParts(date: Date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekdayIndex: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    weekday: weekdayIndex[get("weekday")] ?? 0,
  };
}

export function todayStr(): string {
  const p = toCairoParts();
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function nowStamp(): string {
  const p = toCairoParts();
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function diffDays(from: string, to: string): number {
  const [fy, fm, fd] = splitDate(from);
  const [ty, tm, td] = splitDate(to);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86400000);
}

function splitDate(s: string): [number, number, number] {
  const [y, m, d] = s.split(" ")[0].split("-").map(Number);
  return [y, m, d];
}

export function weekdayOf(dateStr: string): number {
  const [y, m, d] = splitDate(dateStr);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseStamp(stamp: string): Date {
  const [d, t] = stamp.split(" ");
  const [y, m, dd] = d.split("-").map(Number);
  const [h, mi] = (t ?? "00:00").split(":").map(Number);
  return new Date(y, m - 1, dd, h, mi);
}

export function timeOf(stamp: string): string {
  return stamp.split(" ")[1] ?? "";
}

export function dateOf(stamp: string): string {
  return stamp.split(" ")[0] ?? "";
}

/**
 * Adds minutes to a wall-clock stamp ("YYYY-MM-DD HH:MM"). Computed in UTC so the
 * result does not depend on the server's time zone or its DST changes.
 */
export function addMinutes(stamp: string, minutes: number): string {
  const [d, t] = stamp.split(" ");
  const [y, m, dd] = d.split("-").map(Number);
  const [h, mi] = (t ?? "00:00").split(":").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, dd, h, mi + minutes));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}`;
}

/** True when the string is a real calendar date in "YYYY-MM-DD" form. */
export function isValidDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function slotsForDay(
  schedule: Record<string, { start: string; end: string }>,
  weekday: number,
  durationMin: number
): string[] {
  const window = schedule[String(weekday)];
  if (!window) return [];
  const [sh, sm] = window.start.split(":").map(Number);
  const [eh, em] = window.end.split(":").map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  const slots: string[] = [];
  for (let t = startMin; t + durationMin <= endMin; t += durationMin) {
    slots.push(`${pad(Math.floor(t / 60))}:${pad(t % 60)}`);
  }
  return slots;
}

export function displayDateAr(
  dateStr: string,
  opts: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
  }
): string {
  const [y, m, d] = splitDate(dateStr);
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", opts).format(
    new Date(y, m - 1, d)
  );
}

export function displayTimeAr(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "م" : "ص";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${pad(m)} ${suffix}`;
}

export function greetingAr(): string {
  const h = toCairoParts().hour;
  if (h < 12) return "صباح الخير";
  return "مساء الخير";
}
