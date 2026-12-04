"use client";

import * as React from "react";
import { CalendarClock, Loader2 } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { displayTimeAr, todayStr } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { Appointment } from "@/lib/types";

export function RescheduleDialog({
  open,
  onClose,
  appointment,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  appointment: Appointment;
  onDone?: () => void;
}) {
  const { toast } = useToast();
  const [date, setDate] = React.useState(appointment.start.split(" ")[0]);
  const [selected, setSelected] = React.useState("");
  const [slots, setSlots] = React.useState<{ time: string; available: boolean }[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setDate(appointment.start.split(" ")[0]);
    setSelected("");
    setError("");
  }, [open, appointment]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/appointments?doctorId=${appointment.doctorId}&date=${date}&patientId=${appointment.patientId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data.ok) setSlots(data.slots);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, date, appointment.doctorId]);

  async function save() {
    if (!selected) {
      setError("اختر وقتًا متاحًا أولًا");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/appointments/${appointment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, time: selected }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "تعذّر إعادة الجدولة");
        return;
      }
      toast({ tone: "success", title: "تمت إعادة الجدولة", description: `${appointment.patientName} → ${date} ${displayTimeAr(selected)}` });
      onDone?.();
      onClose();
    } catch {
      setError("خطأ في الاتصال");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="إعادة جدولة الموعد"
      subtitle={`${appointment.patientName} · ${appointment.doctorName}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button onClick={save} loading={saving}>
            <CalendarClock className="h-4 w-4" />
            تأكيد الموعد الجديد
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="reschedule-date" className="mb-1.5 block text-sm font-medium text-ink">
            التاريخ الجديد
          </label>
          <input
            id="reschedule-date"
            type="date"
            dir="ltr"
            value={date}
            min={todayStr()}
            onChange={(e) => {
              setDate(e.target.value);
              setSelected("");
            }}
            className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-ink">الأوقات المتاحة</p>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> جارٍ تحميل الأوقات…
            </div>
          ) : slots.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-ink-muted">
              لا توجد مواعيد متاحة في هذا اليوم.
            </p>
          ) : (
            <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto pe-1">
              {slots.map((slot) => (
                <button
                  key={slot.time}
                  disabled={!slot.available}
                  onClick={() => setSelected(slot.time)}
                  className={cn(
                    "rounded-lg border px-2 py-2 text-xs font-medium tabular transition-colors",
                    selected === slot.time
                      ? "border-brand-600 bg-brand-700 text-white"
                      : slot.available
                        ? "border-line bg-white text-ink hover:border-brand-300 hover:bg-brand-50"
                        : "cursor-not-allowed border-line/60 bg-slate-50 text-ink-muted/50 line-through"
                  )}
                >
                  {displayTimeAr(slot.time)}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}

        <p className="text-[10px] leading-relaxed text-ink-muted">
          سيُعاد تقييم خطر عدم الحضور بعد إعادة الجدولة، وسيُطلب من المريض تأكيد الموعد الجديد.
        </p>
      </div>
    </Dialog>
  );
}
