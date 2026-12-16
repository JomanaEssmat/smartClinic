"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  UserPlus,
  CalendarDays,
  Clock,
  ArrowRight,
  ArrowLeft,
  Check,
  Loader2,
  Sparkles,
  Stethoscope,
  AlertTriangle,
} from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { RiskBadge } from "@/components/ui/risk-badge";
import { Avatar } from "@/components/ui/avatar";
import { addDays, displayDateAr, displayTimeAr, todayStr, weekdayOf } from "@/lib/time";
import { maskPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Channel, Doctor, RiskBand, RiskFactor, VisitType } from "@/lib/types";

interface PatientOption {
  id: string;
  name: string;
  phone: string;
  noShowRate: number;
  upcomingCount: number;
  riskBand: RiskBand;
  channelPref?: Channel;
}

interface PreviewResult {
  score: number;
  band: RiskBand;
  factors: RiskFactor[];
  modelVersion: string;
}

const CHANNELS: { value: Channel; label: string }[] = [
  { value: "whatsapp", label: "واتساب" },
  { value: "online", label: "أونلاين" },
  { value: "call", label: "مكالمة" },
  { value: "sms", label: "رسالة نصية" },
  { value: "walkin", label: "بدون موعد" },
];

export function BookingDrawer({
  open,
  onClose,
  doctors,
  presetPatient = null,
}: {
  open: boolean;
  onClose: () => void;
  doctors: Doctor[];
  presetPatient?: PatientOption | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [step, setStep] = React.useState<1 | 2 | 3>(1);

  // patient
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<PatientOption[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [patient, setPatient] = React.useState<PatientOption | null>(null);
  const [newMode, setNewMode] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newPhone, setNewPhone] = React.useState("");
  const [newConsent, setNewConsent] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  // schedule
  const [doctorId, setDoctorId] = React.useState(doctors[0]?.id ?? "");
  const [date, setDate] = React.useState(todayStr());
  const [slots, setSlots] = React.useState<{ time: string; available: boolean }[]>([]);
  const [slotsLoading, setSlotsLoading] = React.useState(false);
  const [time, setTime] = React.useState("");

  // details
  const [visitType, setVisitType] = React.useState<VisitType>("followup");
  const [channel, setChannel] = React.useState<Channel>("whatsapp");
  const [notes, setNotes] = React.useState("");
  const [preview, setPreview] = React.useState<PreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setStep(1);
    setQuery("");
    setResults([]);
    setPatient(presetPatient);
    setNewMode(false);
    setNewName("");
    setNewPhone("");
    setNewConsent(false);
    setDate(todayStr());
    setTime("");
    setVisitType("followup");
    setChannel(presetPatient?.channelPref ?? "whatsapp");
    setNotes("");
    setPreview(null);
    setError("");
    setDoctorId(doctors[0]?.id ?? "");
  }, [open, doctors, presetPatient]);

  // patient search
  React.useEffect(() => {
    if (!open || newMode) return;
    if (query.trim().length < 1) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/patients?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (data.ok) setResults(data.patients);
      } catch {
        /* ignore */
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, newMode]);

  // slots
  React.useEffect(() => {
    if (!open || !doctorId || !date) return;
    let cancelled = false;
    setSlotsLoading(true);
    setTime("");
    fetch(`/api/appointments?doctorId=${doctorId}&date=${date}${patient ? `&patientId=${patient.id}` : ""}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data.ok) setSlots(data.slots);
      })
      .finally(() => !cancelled && setSlotsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, doctorId, date, patient]);

  // live risk preview
  React.useEffect(() => {
    if (step !== 3 || !patient || !time) return;
    let cancelled = false;
    setPreviewLoading(true);
    setPreview(null);
    const params = new URLSearchParams({
      preview: "1",
      patientId: patient.id,
      doctorId,
      date,
      time,
      visitType,
      channel,
    });
    fetch(`/api/appointments?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          if (data.ok) setPreview(data.result);
          else setError(data.error ?? "");
        }
      })
      .finally(() => !cancelled && setPreviewLoading(false));
    return () => {
      cancelled = true;
    };
  }, [step, patient, time, doctorId, date, visitType, channel]);

  async function createPatient() {
    if (!newName.trim() || !newPhone.trim()) {
      setError("أدخل اسم المريض ورقم الموبايل");
      return;
    }
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          phone: newPhone.trim(),
          channelPref: channel,
          consentContact: newConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "تعذّر إنشاء المريض");
        return;
      }
      const p = data.patient;
      setPatient({
        id: p.id,
        name: p.name,
        phone: p.phone,
        noShowRate: p.noShowRate,
        upcomingCount: 0,
        riskBand: "low",
      });
      setNewMode(false);
      setStep(2);
      toast({ tone: "success", title: "تم تسجيل المريض", description: p.name });
    } catch {
      setError("خطأ في الاتصال");
    } finally {
      setCreating(false);
    }
  }

  async function confirm() {
    if (!patient || !time) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: patient.id,
          doctorId,
          date,
          time,
          visitType,
          channel,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "تعذّر حفظ الموعد");
        return;
      }
      toast({
        tone: "success",
        title: "تم حجز الموعد",
        description: `${patient.name} · ${displayTimeAr(time)}`,
      });
      onClose();
      router.refresh();
    } catch {
      setError("خطأ في الاتصال");
    } finally {
      setSaving(false);
    }
  }

  const selectedDoctor = doctors.find((d) => d.id === doctorId);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="موعد جديد"
      subtitle={
        step === 1 ? "اختر المريض أولًا" : step === 2 ? "حدد الطبيب والوقت" : "راجع التفاصيل وأكّد"
      }
      footer={
        step === 1 ? (
          <Button onClick={() => (patient ? setStep(2) : setError("اختر مريضًا أولًا"))} disabled={!patient}>
            <ArrowRight className="h-4 w-4 rotate-180" />
            التالي: اختيار الموعد
          </Button>
        ) : step === 2 ? (
          <>
            <Button variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4 rotate-180" />
              رجوع
            </Button>
            <Button onClick={() => setStep(3)} disabled={!time}>
              <ArrowRight className="h-4 w-4 rotate-180" />
              التالي: مراجعة
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={() => setStep(2)}>
              <ArrowLeft className="h-4 w-4 rotate-180" />
              رجوع
            </Button>
            <Button onClick={confirm} loading={saving}>
              <Check className="h-4 w-4" />
              تأكيد الحجز
            </Button>
          </>
        )
      }
    >
      {/* Stepper */}
      <ol className="mb-5 flex items-center gap-2">
        {[
          { n: 1, label: "المريض" },
          { n: 2, label: "الموعد" },
          { n: 3, label: "المراجعة" },
        ].map((s, i) => (
          <React.Fragment key={s.n}>
            <li className="flex items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold",
                  step >= s.n ? "bg-brand-700 text-white" : "bg-slate-100 text-ink-muted"
                )}
              >
                {step > s.n ? <Check className="h-3.5 w-3.5" /> : s.n}
              </span>
              <span className={cn("text-[11px] font-medium", step >= s.n ? "text-ink" : "text-ink-muted")}>
                {s.label}
              </span>
            </li>
            {i < 2 && <li className="h-px flex-1 bg-line" />}
          </React.Fragment>
        ))}
      </ol>

      {error && (
        <p className="mb-4 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}

      {/* STEP 1 */}
      {step === 1 && (
        <div className="space-y-4">
          {patient ? (
            <div className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/60 p-3">
              <Avatar name={patient.name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{patient.name}</p>
                <p className="mt-0.5 text-xs tabular text-ink-muted" dir="ltr">
                  {maskPhone(patient.phone)}
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <RiskBadge band={patient.riskBand} />
                  <span className="text-[10px] text-ink-muted">
                    غياب سابق {Math.round(patient.noShowRate * 100)}% · {patient.upcomingCount} مواعيد قادمة
                  </span>
                </div>
              </div>
              <button
                onClick={() => setPatient(null)}
                className="text-[11px] font-semibold text-brand-700 hover:underline"
              >
                تغيير
              </button>
            </div>
          ) : (
            <>
              {!newMode ? (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-muted" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="ابحث بالاسم أو الموبايل…"
                      className="h-11 w-full rounded-xl border border-line bg-white ps-9 pe-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      autoFocus
                    />
                    {searching && (
                      <Loader2 className="absolute inset-y-0 end-3 my-auto h-4 w-4 animate-spin text-ink-muted" />
                    )}
                  </div>

                  <div className="max-h-72 space-y-1.5 overflow-y-auto pe-1">
                    {query.trim().length === 0 ? (
                      <EmptyHint text="اكتب اسم المريض أو رقم الموبايل للبحث في السجل." />
                    ) : results.length === 0 && !searching ? (
                      <EmptyHint text="لا توجد نتائج. يمكنك تسجيل مريض جديد." />
                    ) : (
                      results.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => setPatient(p)}
                          className="flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-right transition-colors hover:border-brand-100 hover:bg-brand-50/50"
                        >
                          <Avatar name={p.name} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-ink">{p.name}</p>
                            <p className="text-[10px] tabular text-ink-muted" dir="ltr">
                              {maskPhone(p.phone)}
                            </p>
                          </div>
                          <RiskBadge band={p.riskBand} />
                        </button>
                      ))
                    )}
                  </div>

                  <button
                    onClick={() => setNewMode(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand-300 bg-brand-50/40 px-3 py-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    تسجيل مريض جديد
                  </button>
                </>
              ) : (
                <div className="space-y-3 rounded-2xl border border-line bg-slate-50/60 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-ink">بيانات المريض الجديد</p>
                    <button
                      onClick={() => setNewMode(false)}
                      className="text-[11px] font-medium text-ink-muted hover:text-ink"
                    >
                      رجوع للبحث
                    </button>
                  </div>
                  <Input
                    label="الاسم بالكامل"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="مثال: أحمد محمود سليم"
                  />
                  <Input
                    label="رقم الموبايل"
                    dir="ltr"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                  />
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-slate-50/60 px-3 py-2">
                    <p className="text-xs text-ink">وافق المريض على التواصل للتذكير</p>
                    <Switch checked={newConsent} onChange={setNewConsent} label="وافق المريض على التواصل" />
                  </div>
                  <Button onClick={createPatient} loading={creating} className="w-full">
                    <UserPlus className="h-4 w-4" />
                    حفظ المريض ومتابعة الحجز
                  </Button>
                </div>
              )}
            </>
          )}

          <div className="rounded-xl bg-brand-50/60 px-3 py-2.5">
            <p className="text-[10px] font-semibold text-brand-800">حجز في أقل من 3 خطوات</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-brand-700/70">
              ابحث عن المريض ← اختر الوقت المتاح ← أكّد. درجة الخطورة تظهر قبل التأكيد.
            </p>
          </div>
        </div>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium text-ink">الطبيب</p>
            <div className="grid grid-cols-2 gap-2">
              {doctors.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setDoctorId(d.id)}
                  className={cn(
                    "rounded-xl border p-2.5 text-right transition-colors",
                    doctorId === d.id
                      ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500/30"
                      : "border-line bg-white hover:border-brand-200"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
                    <p className="truncate text-xs font-semibold text-ink">{d.name}</p>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-ink-muted">
                    {d.specialty} · {d.room}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-ink">التاريخ</p>
            <div className="flex gap-2">
              {[
                { label: "اليوم", value: todayStr() },
                { label: "غدًا", value: addDays(todayStr(), 1) },
                { label: "بعد غد", value: addDays(todayStr(), 2) },
              ].map((d) => (
                <button
                  key={d.value}
                  onClick={() => setDate(d.value)}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-[11px] font-medium transition-colors",
                    date === d.value
                      ? "border-brand-500 bg-brand-50 text-brand-800"
                      : "border-line bg-white text-ink-soft hover:bg-slate-50"
                  )}
                >
                  {d.label}
                </button>
              ))}
              <input
                type="date"
                dir="ltr"
                value={date}
                min={todayStr()}
                onChange={(e) => setDate(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-line bg-white px-2 text-[11px] focus:border-brand-500 focus:outline-none"
              />
            </div>
            <p className="mt-1 text-[10px] text-ink-muted">
              {weekdayOf(date) === 5 ? "الجمعة — دوام مختصر" : "موعد العمل حسب جدول الطبيب"}
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-ink">الأوقات المتاحة</p>
              {selectedDoctor && (
                <span className="text-[10px] text-ink-muted">مدة الكشف {selectedDoctor.durationMin} دقيقة</span>
              )}
            </div>
            {slotsLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> جارٍ تحميل الأوقات…
              </div>
            ) : slots.length === 0 ? (
              <EmptyHint text="لا توجد مواعيد متاحة لهذا الطبيب في هذا اليوم." />
            ) : (
              <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto pe-1">
                {slots.map((slot) => (
                  <button
                    key={slot.time}
                    disabled={!slot.available}
                    onClick={() => setTime(slot.time)}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-xs font-medium tabular transition-colors",
                      time === slot.time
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

          {selectedDoctor && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[10px] text-ink-muted">
              <Stethoscope className="h-3.5 w-3.5" />
              {selectedDoctor.name} · {selectedDoctor.specialty} · {selectedDoctor.room}
            </div>
          )}
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && patient && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-slate-50/60 p-3">
            <div className="flex items-center gap-3">
              <Avatar name={patient.name} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{patient.name}</p>
                <p className="text-[10px] text-ink-muted" dir="ltr">
                  {maskPhone(patient.phone)}
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line/70 pt-3 text-[11px]">
              <div className="flex items-center gap-1.5 text-ink-soft">
                <Stethoscope className="h-3.5 w-3.5 text-ink-muted" />
                {selectedDoctor?.name}
              </div>
              <div className="flex items-center gap-1.5 text-ink-soft">
                <CalendarDays className="h-3.5 w-3.5 text-ink-muted" />
                {displayDateAr(date, { weekday: "short", day: "numeric", month: "short" })}
              </div>
              <div className="flex items-center gap-1.5 text-ink-soft">
                <Clock className="h-3.5 w-3.5 text-ink-muted" />
                {displayTimeAr(time)}
              </div>
              <div className="text-ink-muted">{selectedDoctor?.room}</div>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-ink">نوع الزيارة</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { value: "first" as VisitType, label: "كشف أول" },
                { value: "followup" as VisitType, label: "متابعة" },
              ].map((v) => (
                <button
                  key={v.value}
                  onClick={() => setVisitType(v.value)}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors",
                    visitType === v.value
                      ? "border-brand-500 bg-brand-50 text-brand-800"
                      : "border-line bg-white text-ink-soft hover:bg-slate-50"
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-ink">قناة الحجز</p>
            <div className="flex flex-wrap gap-1.5">
              {CHANNELS.map((c) => (
                <button
                  key={c.value}
                  onClick={() => setChannel(c.value)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors",
                    channel === c.value
                      ? "border-brand-500 bg-brand-50 text-brand-800"
                      : "border-line bg-white text-ink-soft hover:bg-slate-50"
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="booking-notes" className="mb-1.5 block text-sm font-medium text-ink">
              ملاحظات <span className="font-normal text-ink-muted">(اختياري)</span>
            </label>
            <textarea
              id="booking-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="مثال: يفضل الموعد المسائي، يحتاج تقرير طبي…"
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          {/* Live risk preview */}
          <div
            className={cn(
              "rounded-2xl border p-4",
              preview?.band === "high"
                ? "border-rose-100 bg-rose-50/60"
                : preview?.band === "medium"
                  ? "border-amber-100 bg-amber-50/60"
                  : "border-emerald-100 bg-emerald-50/50"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand-600" />
                <p className="text-sm font-semibold text-ink">تقييم الخطورة قبل التأكيد</p>
              </div>
              {preview && <RiskBadge band={preview.band} score={preview.score} size="md" />}
            </div>
            {previewLoading ? (
              <div className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> جارٍ حساب درجة الخطورة…
              </div>
            ) : preview ? (
              <>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">
                  {preview.factors[0]?.label ?? "لا توجد عوامل مؤثرة"}
                  {preview.factors[1] ? ` · ${preview.factors[1].label}` : ""}
                </p>
                <p className="mt-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[10px] text-ink-muted">
                  الإجراء المقترح:{" "}
                  {preview.band === "high"
                    ? "مكالمة تأكيد + احتياطي من قائمة الانتظار"
                    : preview.band === "medium"
                      ? "تذكير إضافي وطلب تأكيد"
                      : "تذكير عادي قبل الموعد بـ 24 ساعة"}
                </p>
              </>
            ) : (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                {error || "اختر وقتًا لحساب درجة الخطورة"}
              </p>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}

function EmptyHint({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-slate-50/60 px-3 py-6 text-center text-[11px] leading-relaxed text-ink-muted">
      {text}
    </div>
  );
}
