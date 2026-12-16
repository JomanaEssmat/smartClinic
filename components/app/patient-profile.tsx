"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  Eye,
  EyeOff,
  CalendarPlus,
  CalendarClock,
  History,
  MessageSquare,
  ShieldCheck,
  Info,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { RiskBadge } from "@/components/ui/risk-badge";
import { Tabs } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { BookingLauncher } from "@/components/app/booking-launcher";
import { EditPatientButton } from "@/components/app/edit-patient-dialog";
import { AttendanceChart } from "@/components/app/attendance-chart";
import { displayDateAr, displayTimeAr } from "@/lib/time";
import {
  CHANNEL_LABEL,
  STATUS_CLASSES,
  STATUS_LABEL,
  VISIT_LABEL,
  maskPhone,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Appointment, Doctor, Patient } from "@/lib/types";

export function PatientProfile({
  patient,
  visits,
  upcoming,
  doctors,
  canEdit,
}: {
  patient: Patient;
  visits: Appointment[];
  upcoming: Appointment[];
  doctors: Doctor[];
  /** Reception and management can edit and book; doctors only read. */
  canEdit: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = React.useState("visits");
  const [phoneVisible, setPhoneVisible] = React.useState(false);
  const [consentContact, setConsentContact] = React.useState(patient.consentContact);
  const [consentAnalysis, setConsentAnalysis] = React.useState(patient.consentAnalysis);

  async function updateConsent(field: "consent_contact" | "consent_analysis", value: boolean) {
    if (field === "consent_contact") setConsentContact(value);
    else setConsentAnalysis(value);
    try {
      const res = await fetch(`/api/patients/${patient.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, value }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast({ tone: "error", title: "تعذّر تحديث الموافقة", description: data.error });
        if (field === "consent_contact") setConsentContact(!value);
        else setConsentAnalysis(!value);
        return;
      }
      toast({
        tone: "success",
        title: "تم تحديث الموافقة",
        description: "تم تسجيل التعديل في سجل التدقيق.",
      });
      router.refresh();
    } catch {
      toast({ tone: "error", title: "خطأ في الاتصال" });
    }
  }

  const attended = visits.filter((v) => v.status === "completed").length;
  const missed = visits.filter((v) => v.status === "no_show").length;
  const chartVisits = [...visits]
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(-10)
    .map((v) => ({
      label: v.start.slice(5, 10).replace("-", "/"),
      status: v.status,
    }));

  const preset = {
    id: patient.id,
    name: patient.name,
    phone: patient.phone,
    noShowRate: patient.noShowRate,
    upcomingCount: patient.upcomingCount,
    riskBand: patient.riskBand,
    channelPref: patient.channelPref,
  };

  return (
    <div className="space-y-5">
      <Link
        href="/patients"
        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition-colors hover:text-brand-700"
      >
        <ChevronLeft className="h-3.5 w-3.5 rotate-180" />
        العودة لسجل المرضى
      </Link>

      <header className="rounded-2xl border border-line bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={patient.name} size="xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-ink">{patient.name}</h1>
              <RiskBadge band={patient.riskBand} />
              {patient.consentContact ? (
                <Badge tone="success">
                  <ShieldCheck className="h-3 w-3" />
                  موافقة تواصل
                </Badge>
              ) : (
                <Badge tone="danger">بدون موافقة تواصل</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              ملف {patient.id.length > 12 ? patient.id.slice(0, 8) : patient.id}
              {patient.gender && <> · {patient.gender === "female" ? "أنثى" : "ذكر"}</>}
              {patient.birthYear && <> · مواليد {patient.birthYear}</>}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-soft">
              <span className="inline-flex items-center gap-1.5" dir="ltr">
                {phoneVisible ? patient.phone : maskPhone(patient.phone)}
                <button
                  onClick={() => setPhoneVisible((v) => !v)}
                  className="rounded-md p-1 text-ink-muted hover:bg-slate-100 hover:text-ink"
                  aria-label={phoneVisible ? "إخفاء الرقم" : "إظهار الرقم"}
                >
                  {phoneVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="h-3.5 w-3.5" />
                يفضّل: {CHANNEL_LABEL[patient.channelPref]}
              </span>
            </div>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <EditPatientButton patient={patient} />
              <BookingLauncher
                doctors={doctors}
                presetPatient={preset}
                label="حجز موعد"
                size="md"
              />
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line/80 pt-4 sm:grid-cols-4">
          <ProfileStat label="إجمالي الزيارات" value={patient.totalVisits} />
          <ProfileStat label="نسبة الغياب السابقة" value={`${Math.round(patient.noShowRate * 100)}%`} />
          <ProfileStat label="مواعيد قادمة" value={patient.upcomingCount} />
          <ProfileStat
            label="آخر زيارة"
            value={
              patient.lastVisit
                ? displayDateAr(patient.lastVisit.split(" ")[0], { day: "numeric", month: "short" })
                : "—"
            }
          />
        </div>
      </header>

      <Tabs
        items={[
          { value: "visits", label: "الزيارات", count: visits.length },
          { value: "upcoming", label: "مواعيد قادمة", count: upcoming.length },
          { value: "behavior", label: "سلوك الحضور" },
          { value: "contact", label: "التواصل والموافقات" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "visits" && (
        <div className="rounded-2xl border border-line bg-white shadow-card">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <History className="h-4 w-4 text-brand-600" />
            <h2 className="text-sm font-semibold text-ink">سجل الزيارات السابقة</h2>
          </div>
          {visits.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-ink-muted">لا توجد زيارات سابقة.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-right text-sm">
                <thead>
                  <tr className="border-b border-line bg-slate-50/60 text-[11px] text-ink-muted">
                    <th className="px-4 py-2.5 font-medium">التاريخ</th>
                    <th className="px-4 py-2.5 font-medium">الطبيب</th>
                    <th className="px-4 py-2.5 font-medium">نوع الزيارة</th>
                    <th className="px-4 py-2.5 font-medium">الحالة</th>
                    <th className="px-4 py-2.5 font-medium">الخطورة</th>
                    <th className="px-4 py-2.5 font-medium">الانتظار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {[...visits]
                    .sort((a, b) => b.start.localeCompare(a.start))
                    .slice(0, 20)
                    .map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 text-xs text-ink-soft">
                          {displayDateAr(v.start.split(" ")[0], { day: "numeric", month: "short", year: "numeric" })}
                        </td>
                        <td className="px-4 py-2.5 text-xs font-medium text-ink">{v.doctorName}</td>
                        <td className="px-4 py-2.5 text-[11px] text-ink-muted">{VISIT_LABEL[v.visitType]}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={cn(
                              "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium",
                              STATUS_CLASSES[v.status]
                            )}
                          >
                            {STATUS_LABEL[v.status]}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <RiskBadge band={v.riskBand} score={v.riskScore} />
                        </td>
                        <td className="px-4 py-2.5 text-[11px] tabular text-ink-soft">
                          {v.waitMinutes !== null ? `${v.waitMinutes} دقيقة` : "—"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "upcoming" && (
        <div className="rounded-2xl border border-line bg-white shadow-card">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <CalendarClock className="h-4 w-4 text-brand-600" />
            <h2 className="text-sm font-semibold text-ink">المواعيد القادمة</h2>
          </div>
          {upcoming.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-xs text-ink-muted">لا توجد مواعيد قادمة لهذا المريض.</p>
              {canEdit && (
                <div className="mt-3">
                  <BookingLauncher doctors={doctors} presetPatient={preset} label="حجز موعد جديد" size="sm" />
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-line/70">
              {upcoming.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="flex h-11 w-11 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800">
                    <span className="text-sm font-bold leading-none tabular">
                      {Number(a.start.slice(8, 10))}
                    </span>
                    <span className="text-[9px]">{displayDateAr(a.start.split(" ")[0], { month: "short" })}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">{a.doctorName}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {displayTimeAr(a.start.split(" ")[1])} · {VISIT_LABEL[a.visitType]} · {CHANNEL_LABEL[a.channel]}
                    </p>
                  </div>
                  <RiskBadge band={a.riskBand} score={a.riskScore} />
                  <Link
                    href={`/appointments?view=day&date=${a.start.split(" ")[0]}`}
                    className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-medium text-ink-soft hover:bg-slate-50"
                  >
                    في التقويم
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "behavior" && (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
            <h2 className="text-sm font-semibold text-ink">آخر 10 زيارات</h2>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              كل عمود يمثل زيارة — الأخضر حضور، الأحمر غياب، الرمادي إلغاء.
            </p>
            <div className="mt-3">
              <AttendanceChart visits={chartVisits} />
            </div>
          </div>
          <div className="space-y-3">
            <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
              <h3 className="text-sm font-semibold text-ink">ملخص الحضور</h3>
              <div className="mt-3 space-y-2.5">
                <SummaryRow label="حضر" value={attended} tone="success" />
                <SummaryRow label="لم يحضر" value={missed} tone="danger" />
                <SummaryRow label="إجمالي الزيارات" value={patient.totalVisits} tone="brand" />
              </div>
            </div>
            <div className="rounded-2xl border border-brand-100 bg-brand-50/50 p-4">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                <div>
                  <p className="text-xs font-semibold text-brand-800">توصية النظام</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-brand-700/80">
                    {patient.noShowRate >= 0.3
                      ? "المريض ضمن الفئة المرتفعة الخطورة. يُفضل تأكيد الموعد هاتفيًا وإرسال تذكير قبل الموعد بـ 24 ساعة."
                      : patient.noShowRate >= 0.15
                        ? "نسبة غياب متوسطة. يكفي تذكير واتساب مع طلب تأكيد قبل الموعد."
                        : "سجل حضور منتظم. التذكير العادي كافٍ."}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "contact" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
            <h2 className="text-sm font-semibold text-ink">الموافقات</h2>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              لا تُرسل تذكيرات ولا تُستخدم البيانات في التحليل بدون موافقة صريحة.
            </p>
            <div className="mt-4 space-y-4">
              <div className="flex items-start justify-between gap-3 rounded-xl border border-line bg-slate-50/60 p-3">
                <div>
                  <p className="text-xs font-semibold text-ink">الموافقة على التواصل</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-ink-muted">
                    واتساب / SMS / مكالمات للتذكير بالمواعيد.
                  </p>
                </div>
                <Switch
                  checked={consentContact}
                  onChange={(v) => updateConsent("consent_contact", v)}
                  disabled={!canEdit}
                  label="الموافقة على التواصل"
                />
              </div>
              <div className="flex items-start justify-between gap-3 rounded-xl border border-line bg-slate-50/60 p-3">
                <div>
                  <p className="text-xs font-semibold text-ink">الموافقة على التحليل</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-ink-muted">
                    استخدام بيانات الحضور في تحسين توقع عدم الحضور.
                  </p>
                </div>
                <Switch
                  checked={consentAnalysis}
                  onChange={(v) => updateConsent("consent_analysis", v)}
                  disabled={!canEdit}
                  label="الموافقة على التحليل"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
            <h2 className="text-sm font-semibold text-ink">بيانات التواصل</h2>
            <div className="mt-3 space-y-3">
              <div className="flex items-center justify-between border-b border-line/70 pb-2.5">
                <span className="text-xs text-ink-muted">قناة التواصل المفضلة</span>
                <span className="text-xs font-semibold text-ink">{CHANNEL_LABEL[patient.channelPref]}</span>
              </div>
              <div className="flex items-center justify-between border-b border-line/70 pb-2.5">
                <span className="text-xs text-ink-muted">رقم الموبايل</span>
                <span className="text-xs tabular text-ink" dir="ltr">
                  {phoneVisible ? patient.phone : maskPhone(patient.phone)}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-line/70 pb-2.5">
                <span className="text-xs text-ink-muted">الرقم القومي</span>
                <span className="text-xs tabular text-ink-soft" dir="ltr">
                  ••••••••{patient.nationalId.slice(-4)}
                </span>
              </div>
              <div className="pt-1">
                <span className="text-xs text-ink-muted">ملاحظات</span>
                <p className="mt-1 rounded-xl bg-slate-50 p-2.5 text-[11px] leading-relaxed text-ink-soft">
                  {patient.notes || "لا توجد ملاحظات."}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50/70 px-3 py-2.5">
      <p className="text-[10px] text-ink-muted">{label}</p>
      <p className="mt-0.5 text-lg font-bold tabular text-ink">{value}</p>
    </div>
  );
}

function SummaryRow({ label, value, tone }: { label: string; value: number; tone: string }) {
  const dot =
    tone === "success" ? "bg-emerald-500" : tone === "danger" ? "bg-rose-500" : "bg-brand-500";
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="flex items-center gap-2 text-ink-soft">
        <span className={`h-2 w-2 rounded-full ${dot}`} />
        {label}
      </span>
      <span className="font-semibold tabular text-ink">{value}</span>
    </div>
  );
}
