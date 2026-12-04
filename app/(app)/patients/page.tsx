import Link from "next/link";
import { redirect } from "next/navigation";
import { Search, Users, ShieldAlert, CalendarClock, ChevronLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { listAppointments, listPatients } from "@/lib/queries";
import { Avatar } from "@/components/ui/avatar";
import { RiskBadge } from "@/components/ui/risk-badge";
import { EmptyState } from "@/components/ui/misc";
import { CreatePatientTrigger } from "@/components/app/create-patient-trigger";
import { displayDateAr } from "@/lib/time";
import { maskPhone } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const doctorPatientIds =
    user.role === "doctor" && user.doctorId
      ? new Set(listAppointments({ doctorId: user.doctorId }).map((a) => a.patientId))
      : null;
  const patients = listPatients(q).filter(
    (p) => !doctorPatientIds || doctorPatientIds.has(p.id)
  );
  const highRisk = patients.filter((p) => p.riskBand === "high").length;
  const withUpcoming = patients.filter((p) => p.upcomingCount > 0).length;
  const noConsent = patients.filter((p) => !p.consentContact).length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">سجل المرضى</h1>
          <p className="mt-1 text-sm text-ink-muted">
            بحث سريع بالاسم أو الموبايل أو رقم الملف، مع سجل الحضور والموافقات.
          </p>
        </div>
        <CreatePatientTrigger />
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MiniStat icon={<Users className="h-4 w-4" />} label="إجمالي المرضى" value={patients.length} tone="brand" />
        <MiniStat icon={<ShieldAlert className="h-4 w-4" />} label="مرضى عاليو الخطورة" value={highRisk} tone="rose" />
        <MiniStat icon={<CalendarClock className="h-4 w-4" />} label="لديهم مواعيد قادمة" value={withUpcoming} tone="sky" />
      </div>

      <div className="rounded-2xl border border-line bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <form method="get" action="/patients" className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-muted" />
            <input
              name="q"
              defaultValue={q}
              placeholder="ابحث بالاسم أو الموبايل…"
              className="h-9 w-full rounded-xl border border-line bg-white ps-9 pe-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </form>
          <p className="text-[11px] text-ink-muted">
            {q ? `نتائج البحث عن «${q}»` : "كل المرضى"} · {patients.length}
          </p>
        </div>

        {patients.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="لا يوجد مرضى مطابقون"
            hint={q ? "جرّب اسمًا أو رقم موبايل مختلفًا." : "ابدأ بتسجيل أول مريض."}
            action={<CreatePatientTrigger label="تسجيل مريض" />}
          />
        ) : (
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[900px] text-right text-sm">
              <thead>
                <tr className="sticky top-0 z-10 border-b border-line bg-slate-50 text-[11px] text-ink-muted">
                  <th className="px-4 py-2.5 font-medium">المريض</th>
                  <th className="px-4 py-2.5 font-medium">الهاتف</th>
                  <th className="px-4 py-2.5 font-medium">آخر زيارة</th>
                  <th className="px-4 py-2.5 font-medium">نسبة الغياب</th>
                  <th className="px-4 py-2.5 font-medium">مواعيد قادمة</th>
                  <th className="px-4 py-2.5 font-medium">الخطورة</th>
                  <th className="min-w-[150px] px-4 py-2.5 font-medium">الموافقات</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {patients.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={p.name} size="sm" />
                        <div className="min-w-0">
                          <Link
                            href={`/patients/${p.id}`}
                            className="block max-w-[200px] truncate text-xs font-semibold text-ink hover:text-brand-700"
                          >
                            {p.name}
                          </Link>
                          <span className="text-[10px] tabular text-ink-muted" dir="ltr">
                            {p.id}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs tabular text-ink-soft" dir="ltr">
                      {maskPhone(p.phone)}
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-ink-soft">
                      {p.lastVisit
                        ? displayDateAr(p.lastVisit.split(" ")[0], { day: "numeric", month: "short" })
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-9 text-xs font-semibold tabular text-ink">
                          {Math.round(p.noShowRate * 100)}%
                        </span>
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                          <span
                            className={`block h-full rounded-full ${
                              p.noShowRate >= 0.3
                                ? "bg-rose-400"
                                : p.noShowRate >= 0.15
                                  ? "bg-amber-400"
                                  : "bg-emerald-400"
                            }`}
                            style={{ width: `${Math.min(100, p.noShowRate * 100)}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs tabular text-ink-soft">{p.upcomingCount}</td>
                    <td className="px-4 py-2.5">
                      <RiskBadge band={p.riskBand} />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-nowrap items-center gap-1">
                        <span
                          className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-medium ${
                            p.consentContact ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {p.consentContact ? "تواصل" : "لا تواصل"}
                        </span>
                        <span
                          className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-medium ${
                            p.consentAnalysis ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {p.consentAnalysis ? "تحليل" : "لا تحليل"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/patients/${p.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-medium text-ink-soft transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
                      >
                        الملف
                        <ChevronLeft className="h-3 w-3 rotate-180" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[10px] text-ink-muted">
        {noConsent > 0
          ? `${noConsent} مريض بدون موافقة تواصل — لا تُرسل لهم تذكيرات.`
          : "جميع المرضى لديهم موافقة تواصل مسجلة."}
      </p>
    </div>
  );
}

function MiniStat({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: "brand" | "rose" | "sky";
}) {
  const tones = {
    brand: "bg-brand-50 text-brand-700",
    rose: "bg-rose-50 text-rose-600",
    sky: "bg-sky-50 text-sky-600",
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-card">
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${tones[tone]}`}>{icon}</span>
      <div>
        <p className="text-[11px] text-ink-muted">{label}</p>
        <p className="text-lg font-bold leading-tight tabular text-ink">{value}</p>
      </div>
    </div>
  );
}
