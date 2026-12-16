"use client";

import * as React from "react";
import { CalendarCheck, CalendarX, MapPin, Phone, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api-client";
import { STATUS_LABEL } from "@/lib/format";
import { displayDateAr, displayTimeAr } from "@/lib/time";
import type { PatientLinkView } from "@/lib/queries";

export function PatientLinkCard({ token, initial }: { token: string; initial: PatientLinkView }) {
  const [view, setView] = React.useState(initial);
  const [pending, setPending] = React.useState<"confirm" | "cancel" | null>(null);
  const [askCancel, setAskCancel] = React.useState(false);
  const [error, setError] = React.useState("");

  async function act(action: "confirm" | "cancel") {
    setPending(action);
    setError("");
    const result = await sendJson<{ view: PatientLinkView }>(`/api/public/links/${token}`, "POST", { action });
    setPending(null);
    setAskCancel(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setView(result.view);
  }

  const date = view.start.slice(0, 10);
  const time = view.start.slice(11, 16);

  return (
    <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-white shadow-card">
      <div className="bg-brand-700 px-5 py-4 text-white">
        <p className="text-xs opacity-80">{view.branchName}</p>
        <h1 className="mt-0.5 text-lg font-bold">أهلاً {view.patientFirstName}</h1>
      </div>

      <div className="space-y-3 px-5 py-4 text-sm">
        <div className="flex items-start gap-2.5">
          <Stethoscope className="mt-0.5 h-4 w-4 text-brand-700" />
          <div>
            <p className="font-semibold text-ink">{view.doctorName}</p>
            <p className="text-xs text-ink-muted">{view.doctorSpecialty}</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <CalendarCheck className="mt-0.5 h-4 w-4 text-brand-700" />
          <p className="text-ink">
            {displayDateAr(date, { weekday: "long", day: "numeric", month: "long" })} — الساعة {displayTimeAr(time)}
          </p>
        </div>
        {view.branchAddress && (
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 text-brand-700" />
            <p className="text-xs text-ink-soft">{view.branchAddress}</p>
          </div>
        )}
        {view.branchPhone && (
          <div className="flex items-start gap-2.5">
            <Phone className="mt-0.5 h-4 w-4 text-brand-700" />
            <a href={`tel:${view.branchPhone}`} className="text-xs text-ink-soft underline" dir="ltr">
              {view.branchPhone}
            </a>
          </div>
        )}

        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs">
          حالة الموعد: <span className="font-semibold text-ink">{STATUS_LABEL[view.status]}</span>
        </div>

        {view.status === "confirmed" && (
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            شكرًا لتأكيدك، في انتظارك في موعدك.
          </p>
        )}
        {view.status === "cancelled" && (
          <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-ink-soft">
            تم إلغاء الموعد. لحجز موعد جديد تواصل مع العيادة.
          </p>
        )}
        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
      </div>

      {(view.canConfirm || view.canCancel) && (
        <div className="space-y-2 border-t border-line px-5 py-4">
          {view.canConfirm && (
            <Button className="w-full" onClick={() => act("confirm")} loading={pending === "confirm"} disabled={!!pending}>
              <CalendarCheck className="h-4 w-4" />
              تأكيد الحضور
            </Button>
          )}
          {view.canCancel &&
            (askCancel ? (
              <div className="space-y-2 rounded-xl border border-rose-100 bg-rose-50/60 p-3">
                <p className="text-xs text-rose-800">متأكد من إلغاء الموعد؟ سيُتاح الوقت لمريض آخر.</p>
                <div className="flex gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    className="flex-1"
                    onClick={() => act("cancel")}
                    loading={pending === "cancel"}
                    disabled={!!pending}
                  >
                    نعم، إلغاء الموعد
                  </Button>
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => setAskCancel(false)}>
                    رجوع
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" className="w-full" onClick={() => setAskCancel(true)} disabled={!!pending}>
                <CalendarX className="h-4 w-4" />
                لا أستطيع الحضور — إلغاء الموعد
              </Button>
            ))}
        </div>
      )}
    </div>
  );
}
