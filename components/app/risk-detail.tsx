"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, Siren, UserRound } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RiskBadge } from "@/components/ui/risk-badge";
import { Avatar } from "@/components/ui/avatar";
import { RiskActionGroup } from "@/components/app/risk-actions";
import { suggestedAction } from "@/lib/ml";
import { displayDateAr, displayTimeAr } from "@/lib/time";
import { CHANNEL_LABEL, VISIT_LABEL, maskPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Appointment } from "@/lib/types";

export function RiskDetail({ appointment }: { appointment: Appointment }) {
  const [open, setOpen] = React.useState(false);
  const a = appointment;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-medium text-ink-soft transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
      >
        <Eye className="h-3.5 w-3.5" />
        التفاصيل
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="تفاصيل تقييم الخطورة"
        subtitle={`${displayDateAr(a.start.split(" ")[0])} · ${displayTimeAr(a.start.split(" ")[1])}`}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إغلاق
            </Button>
            <Link
              href={`/patients/${a.patientId}`}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-slate-50"
            >
              <UserRound className="ms-2 h-4 w-4" />
              ملف المريض
            </Link>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-slate-50/60 p-3">
            <Avatar name={a.patientName ?? ""} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{a.patientName}</p>
              <p className="mt-0.5 text-[11px] text-ink-muted" dir="ltr">
                {maskPhone(a.patientPhone ?? "")}
              </p>
              <p className="mt-1 text-[10px] text-ink-muted">
                {a.doctorName} · {VISIT_LABEL[a.visitType]} · {CHANNEL_LABEL[a.channel]}
              </p>
            </div>
            <RiskBadge band={a.riskBand} score={a.riskScore} size="md" />
          </div>

          <div
            className={cn(
              "rounded-2xl border p-4",
              a.riskBand === "high"
                ? "border-rose-100 bg-rose-50/60"
                : a.riskBand === "medium"
                  ? "border-amber-100 bg-amber-50/60"
                  : "border-emerald-100 bg-emerald-50/50"
            )}
          >
            <div className="flex items-center gap-2">
              <Siren className="h-4 w-4 text-ink-soft" />
              <p className="text-sm font-semibold text-ink">درجة الخطورة {a.riskScore}%</p>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/80">
              <div
                className={cn(
                  "h-full rounded-full",
                  a.riskBand === "high" ? "bg-rose-500" : a.riskBand === "medium" ? "bg-amber-500" : "bg-emerald-500"
                )}
                style={{ width: `${Math.max(5, a.riskScore)}%` }}
              />
            </div>
            <ul className="mt-3 space-y-1.5">
              {a.riskFactors.map((f) => (
                <li key={f.label} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-ink-soft">{f.label}</span>
                  <span
                    className={cn(
                      "font-semibold tabular",
                      f.direction === "up" ? "text-rose-600" : "text-emerald-600"
                    )}
                  >
                    {f.direction === "up" ? "+" : "−"}
                    {Math.abs(f.impact)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 rounded-xl bg-white/80 px-3 py-2.5">
              <p className="text-[10px] font-semibold text-ink-muted">الإجراء المقترح</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{suggestedAction(a.riskBand)}</p>
            </div>
            <p className="mt-2 text-[9px] text-ink-muted" dir="ltr">
              {a.modelVersion} · calibrated
            </p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-ink-muted">تنفيذ إجراء:</span>
            <RiskActionGroup appointmentId={a.id} />
          </div>
        </div>
      </Dialog>
    </>
  );
}
