"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Check, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api-client";
import { STATUS_CLASSES, STATUS_LABEL } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { STATUS_TRANSITIONS } from "@/lib/rules";
import type { AppointmentStatus } from "@/lib/types";

interface WaitlistMatch {
  id: string;
  patientName: string;
  preferredDate: string;
}

export function StatusMenu({
  appointmentId,
  status,
  compact = false,
}: {
  appointmentId: string;
  status: AppointmentStatus;
  compact?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [match, setMatch] = React.useState<WaitlistMatch | null>(null);
  const [booking, setBooking] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // The current status first, then the statuses it may move to (see lib/rules.ts).
  const options: AppointmentStatus[] = [status, ...STATUS_TRANSITIONS[status]];

  async function change(next: AppointmentStatus) {
    setOpen(false);
    if (next === status) return;
    setPending(true);
    try {
      const res = await fetch(`/api/appointments/${appointmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast({ tone: "error", title: "تعذّر تحديث الحالة", description: data.error });
        return;
      }
      toast({
        tone: "success",
        title: `تم تحديث الحالة إلى «${STATUS_LABEL[next]}»`,
      });
      // A cancellation freed a slot that someone on the waitlist can take.
      if (data.waitlistMatch) setMatch(data.waitlistMatch);
      router.refresh();
    } catch {
      toast({ tone: "error", title: "خطأ في الاتصال", description: "حاول مرة أخرى." });
    } finally {
      setPending(false);
    }
  }

  async function bookMatch() {
    if (!match) return;
    setBooking(true);
    const result = await sendJson(`/api/waitlist/${match.id}/book`, "POST", { appointmentId });
    setBooking(false);
    if (!result.ok) {
      toast({ tone: "error", title: "تعذّر الحجز", description: result.error });
      return;
    }
    toast({ tone: "success", title: "تم حجز الموعد من قائمة الانتظار", description: match.patientName });
    setMatch(null);
    router.refresh();
  }

  return (
    <div className="relative" ref={ref}>
      <Dialog
        open={!!match}
        onClose={() => setMatch(null)}
        title="الموعد أصبح متاحًا"
        subtitle="يوجد مريض في قائمة الانتظار لنفس الطبيب. احجز له هذا الموعد الآن؟"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setMatch(null)}>
              ليس الآن
            </Button>
            <Button onClick={bookMatch} loading={booking}>
              <ListChecks className="h-4 w-4" />
              احجز له
            </Button>
          </>
        }
      >
        {match && (
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-ink">
            <p className="font-semibold">{match.patientName}</p>
            <p className="mt-1 text-ink-muted">كان يفضّل يوم {match.preferredDate}</p>
          </div>
        )}
      </Dialog>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={pending || options.length === 1}
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
          STATUS_CLASSES[status],
          compact ? "" : "w-full justify-between"
        )}
      >
        <span>{STATUS_LABEL[status]}</span>
        <ChevronDown className="h-3 w-3 opacity-60" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="تغيير حالة الموعد"
          className="absolute inset-x-0 bottom-full z-30 mb-1 overflow-hidden rounded-xl border border-line bg-white p-1 shadow-float animate-dialog"
        >
          {options.map((s) => (
            <button
              key={s}
              role="menuitem"
              onClick={() => change(s)}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-right text-xs text-ink hover:bg-slate-50"
            >
              <span className="inline-flex items-center gap-2">
                <span className={cn("h-1.5 w-1.5 rounded-full", dotClass(s))} />
                {STATUS_LABEL[s]}
              </span>
              {s === status && <Check className="h-3.5 w-3.5 text-brand-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function dotClass(status: AppointmentStatus): string {
  switch (status) {
    case "booked":
      return "bg-slate-400";
    case "confirmed":
      return "bg-teal-500";
    case "arrived":
      return "bg-sky-500";
    case "in_consultation":
      return "bg-indigo-500";
    case "completed":
      return "bg-emerald-500";
    case "no_show":
      return "bg-rose-500";
    case "cancelled":
      return "bg-slate-300";
  }
}
