"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { sendJson } from "@/lib/api-client";
import type { Branch, Doctor, WeeklySchedule } from "@/lib/types";

const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];
const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const COLORS = ["#0F766E", "#0369A1", "#7C3AED", "#B45309", "#BE123C", "#4D7C0F", "#0E7490", "#9333EA"];

type DayRow = { on: boolean; start: string; end: string };
type Form = Omit<Doctor, "id" | "schedule"> & { days: Record<string, DayRow> };

function toForm(doctor: Doctor | null, branches: Branch[]): Form {
  const days: Record<string, DayRow> = {};
  for (let d = 0; d < 7; d++) {
    const win = doctor?.schedule[String(d)];
    days[String(d)] = win ? { on: true, ...win } : { on: !doctor && d !== 5, start: "10:00", end: "16:00" };
  }
  return {
    name: doctor?.name ?? "",
    specialty: doctor?.specialty ?? "",
    room: doctor?.room ?? "",
    branchId: doctor?.branchId ?? branches[0]?.id ?? "",
    durationMin: doctor?.durationMin ?? 20,
    color: doctor?.color ?? COLORS[0],
    maxPerDay: doctor?.maxPerDay ?? 24,
    days,
  };
}

/** Add a doctor (no `doctor`) or edit one, including the weekly working hours. */
export function DoctorDialogButton({ doctor, branches }: { doctor?: Doctor; branches: Branch[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<Form>(() => toForm(doctor ?? null, branches));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  function openDialog() {
    setForm(toForm(doctor ?? null, branches));
    setError("");
    setOpen(true);
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const setDay = (d: string, patch: Partial<DayRow>) =>
    setForm((prev) => ({ ...prev, days: { ...prev.days, [d]: { ...prev.days[d], ...patch } } }));

  async function save() {
    const schedule: WeeklySchedule = {};
    for (const [d, row] of Object.entries(form.days)) {
      if (row.on) schedule[d] = { start: row.start, end: row.end };
    }
    const { days: _days, ...rest } = form;
    setSaving(true);
    setError("");
    const result = await sendJson<{ doctor: Doctor }>(
      doctor ? `/api/doctors/${doctor.id}` : "/api/doctors",
      doctor ? "PUT" : "POST",
      { ...rest, schedule }
    );
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast({ tone: "success", title: doctor ? "تم حفظ بيانات الطبيب" : "تمت إضافة الطبيب", description: result.doctor.name });
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      {doctor ? (
        <Button size="icon" variant="ghost" onClick={openDialog} aria-label="تعديل" title="تعديل البيانات والجدول">
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      ) : (
        <Button size="sm" onClick={openDialog}>
          <Plus className="h-3.5 w-3.5" />
          إضافة طبيب
        </Button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={doctor ? `تعديل ${doctor.name}` : "إضافة طبيب"}
        subtitle="تغيير الجدول أو مدة الكشف يسري على الحجوزات الجديدة فقط؛ المواعيد الحالية لا تتغير."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={save} loading={saving}>
              حفظ
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="الاسم" placeholder="د. …" value={form.name} onChange={(e) => set("name", e.target.value)} />
            <Input label="التخصص" value={form.specialty} onChange={(e) => set("specialty", e.target.value)} />
            <Input label="الغرفة" value={form.room} onChange={(e) => set("room", e.target.value)} />
            <Select label="الفرع" value={form.branchId} onChange={(e) => set("branchId", e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
            <Input
              label="مدة الكشف (دقيقة)"
              type="number"
              min={5}
              max={240}
              value={form.durationMin}
              onChange={(e) => set("durationMin", Number(e.target.value))}
            />
            <Input
              label="الحد الأقصى يوميًا"
              type="number"
              min={1}
              max={200}
              value={form.maxPerDay}
              onChange={(e) => set("maxPerDay", Number(e.target.value))}
            />
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink">اللون في التقويم</p>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => set("color", c)}
                  className={`h-7 w-7 rounded-full border-2 ${form.color === c ? "border-ink" : "border-white"}`}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink">ساعات العمل الأسبوعية</p>
            <div className="divide-y divide-line/70 rounded-xl border border-line">
              {DAY_ORDER.map((d) => {
                const row = form.days[String(d)];
                return (
                  <div key={d} className="flex items-center gap-3 px-3 py-2">
                    <Switch checked={row.on} onChange={(on) => setDay(String(d), { on })} label={DAY_NAMES[d]} />
                    <span className="w-16 text-xs font-medium text-ink">{DAY_NAMES[d]}</span>
                    {row.on ? (
                      <div className="flex items-center gap-2" dir="ltr">
                        <input
                          type="time"
                          value={row.start}
                          onChange={(e) => setDay(String(d), { start: e.target.value })}
                          className="h-8 rounded-lg border border-line px-2 text-xs"
                        />
                        <span className="text-xs text-ink-muted">→</span>
                        <input
                          type="time"
                          value={row.end}
                          onChange={(e) => setDay(String(d), { end: e.target.value })}
                          className="h-8 rounded-lg border border-line px-2 text-xs"
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-ink-muted">إجازة</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}
