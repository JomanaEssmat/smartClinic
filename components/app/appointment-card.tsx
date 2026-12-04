"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  MessageCircle,
  Smartphone,
  Phone,
  Globe,
  Footprints,
  StickyNote,
  CalendarClock,
  UserRound,
  Siren,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { RiskBadge } from "@/components/ui/risk-badge";
import { StatusMenu } from "@/components/app/status-menu";
import { RescheduleDialog } from "@/components/app/reschedule-dialog";
import { maskPhone, STATUS_LABEL, VISIT_LABEL, CHANNEL_LABEL } from "@/lib/format";
import { displayTimeAr, displayDateAr } from "@/lib/time";
import { suggestedAction } from "@/lib/ml";
import { cn } from "@/lib/utils";
import type { Appointment, Channel } from "@/lib/types";

const CHANNEL_ICON: Record<Channel, React.ReactNode> = {
  whatsapp: <MessageCircle className="h-3.5 w-3.5" />,
  sms: <Smartphone className="h-3.5 w-3.5" />,
  call: <Phone className="h-3.5 w-3.5" />,
  online: <Globe className="h-3.5 w-3.5" />,
  walkin: <Footprints className="h-3.5 w-3.5" />,
};

export function AppointmentCard({ appointment, compact = false }: { appointment: Appointment; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [reschedule, setReschedule] = React.useState(false);
  const [phoneVisible, setPhoneVisible] = React.useState(false);

  const a = appointment;
  const isPast = ["completed", "no_show", "cancelled"].includes(a.status);

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "group w-full cursor-pointer border bg-white text-right transition-all hover:border-brand-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
          compact ? "rounded-lg p-2" : "rounded-xl p-3",
          isPast ? "border-line/70 opacity-80" : "border-line",
          a.riskBand === "high" && !isPast && "border-rose-100 bg-rose-50/30"
        )}
      >
        {compact ? (
          <>
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-bold tabular text-ink">
                {displayTimeAr(a.start.split(" ")[1])}
              </span>
              <RiskBadge band={a.riskBand} score={a.riskScore} />
            </div>
            <p className="mt-1 truncate text-[11px] font-semibold text-ink">{a.patientName}</p>
            <p className="mt-0.5 flex items-center gap-1 truncate text-[9px] text-ink-muted">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: a.doctorColor }} />
              {a.doctorName}
              <span className="text-ink-muted/50">·</span>
              {VISIT_LABEL[a.visitType]}
            </p>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="text-sm font-bold tabular text-ink">{displayTimeAr(a.start.split(" ")[1])}</span>
              <span onClick={(e) => e.stopPropagation()} className="flex">
                <StatusMenu appointmentId={a.id} status={a.status} />
              </span>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <Avatar name={a.patientName ?? ""} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-ink">{a.patientName}</p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-ink-muted">
                  {VISIT_LABEL[a.visitType]}
                  <span className="text-ink-muted/50">·</span>
                  <span className="inline-flex items-center gap-0.5">
                    {CHANNEL_ICON[a.channel]}
                    {CHANNEL_LABEL[a.channel]}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <RiskBadge band={a.riskBand} score={a.riskScore} />
              <div className="flex items-center gap-1.5 text-ink-muted">
                {a.notes && <StickyNote className="h-3.5 w-3.5" />}
                {a.reschedules > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] tabular">
                    <CalendarClock className="h-3.5 w-3.5" />
                    {a.reschedules}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="تفاصيل الموعد"
        subtitle={`${displayDateAr(a.start.split(" ")[0])} · ${displayTimeAr(a.start.split(" ")[1])}`}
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
            <Button
              onClick={() => setReschedule(true)}
              disabled={isPast}
            >
              <CalendarClock className="h-4 w-4" />
              إعادة جدولة
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Patient */}
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-slate-50/60 p-3">
            <Avatar name={a.patientName ?? ""} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{a.patientName}</p>
              <p className="mt-0.5 flex items-center gap-2 text-xs tabular text-ink-muted" dir="ltr">
                {phoneVisible ? a.patientPhone : maskPhone(a.patientPhone ?? "")}
                <button
                  className="text-[10px] font-semibold text-brand-700"
                  onClick={() => setPhoneVisible((v) => !v)}
                >
                  {phoneVisible ? "إخفاء" : "إظهار"}
                </button>
              </p>
            </div>
            <StatusMenu appointmentId={a.id} status={a.status} />
          </div>

          {/* Details grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <InfoCell label="الطبيب" value={a.doctorName ?? ""} sub={a.doctorSpecialty} />
            <InfoCell label="الغرفة" value={a.room ?? ""} />
            <InfoCell label="نوع الزيارة" value={VISIT_LABEL[a.visitType]} />
            <InfoCell label="قناة الحجز" value={CHANNEL_LABEL[a.channel]} />
            <InfoCell label="الحالة" value={STATUS_LABEL[a.status]} />
            <InfoCell label="مدة الكشف" value={`${a.leadDays} يوم منذ الحجز`} />
          </div>

          {/* Risk */}
          <div
            className={cn(
              "rounded-2xl border p-4",
              a.riskBand === "high"
                ? "border-rose-100 bg-rose-50/50"
                : a.riskBand === "medium"
                  ? "border-amber-100 bg-amber-50/50"
                  : "border-emerald-100 bg-emerald-50/40"
            )}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Siren className="h-4 w-4 text-ink-soft" />
                <p className="text-sm font-semibold text-ink">تقييم خطر عدم الحضور</p>
              </div>
              <RiskBadge band={a.riskBand} score={a.riskScore} size="md" />
            </div>

            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/80">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  a.riskBand === "high" ? "bg-rose-500" : a.riskBand === "medium" ? "bg-amber-500" : "bg-emerald-500"
                )}
                style={{ width: `${Math.max(6, a.riskScore)}%` }}
              />
            </div>

            {a.riskFactors.length > 0 && (
              <ul className="mt-4 space-y-2">
                {a.riskFactors.map((f) => (
                  <li key={f.label} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[11px] text-ink-soft">{f.label}</span>
                    <span className="h-1.5 w-16 overflow-hidden rounded-full bg-white/70">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          f.direction === "up" ? "bg-rose-400" : "bg-emerald-400"
                        )}
                        style={{ width: `${Math.min(100, Math.abs(f.impact) * 2.4)}%` }}
                      />
                    </span>
                    <span
                      className={cn(
                        "w-8 text-end text-[10px] font-semibold tabular",
                        f.direction === "up" ? "text-rose-600" : "text-emerald-600"
                      )}
                    >
                      {f.direction === "up" ? "+" : "−"}
                      {Math.abs(f.impact)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 rounded-xl bg-white/80 px-3 py-2.5">
              <p className="text-[10px] font-semibold text-ink-muted">الإجراء المقترح</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{suggestedAction(a.riskBand)}</p>
            </div>
            <p className="mt-2 text-[9px] text-ink-muted" dir="ltr">
              model {a.modelVersion} · calibration v1
            </p>
          </div>

          {a.notes && (
            <div className="rounded-xl border border-dashed border-line bg-slate-50 p-3">
              <p className="text-[10px] font-semibold text-ink-muted">ملاحظات</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">{a.notes}</p>
            </div>
          )}
        </div>
      </Drawer>

      <RescheduleDialog
        open={reschedule}
        onClose={() => setReschedule(false)}
        appointment={a}
        onDone={() => {
          setOpen(false);
          router.refresh();
        }}
      />
    </>
  );
}

function InfoCell({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2">
      <p className="text-[10px] text-ink-muted">{label}</p>
      <p className="mt-0.5 truncate text-xs font-semibold text-ink">{value}</p>
      {sub && <p className="truncate text-[10px] text-ink-muted">{sub}</p>}
    </div>
  );
}
