"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { STATUS_CLASSES, STATUS_LABEL } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { STATUS_TRANSITIONS } from "@/lib/rules";
import type { AppointmentStatus } from "@/lib/types";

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
      router.refresh();
    } catch {
      toast({ tone: "error", title: "خطأ في الاتصال", description: "حاول مرة أخرى." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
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
        <div className="absolute inset-x-0 bottom-full z-30 mb-1 overflow-hidden rounded-xl border border-line bg-white p-1 shadow-float animate-dialog">
          {options.map((s) => (
            <button
              key={s}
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
