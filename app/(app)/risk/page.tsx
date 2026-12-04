import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert, Siren, AlertTriangle, ShieldCheck, PhoneCall, ArrowLeft } from "lucide-react";
import { getCurrentUser, can } from "@/lib/auth";
import { getDb, one } from "@/lib/db";
import { listDoctors, listUpcomingRisk } from "@/lib/queries";
import { addDays, displayDateAr, displayTimeAr, todayStr } from "@/lib/time";
import { primaryFactor, suggestedAction } from "@/lib/ml";
import { Avatar } from "@/components/ui/avatar";
import { RiskBadge } from "@/components/ui/risk-badge";
import { EmptyState } from "@/components/ui/misc";
import { RiskActionGroup } from "@/components/app/risk-actions";
import { RiskDetail } from "@/components/app/risk-detail";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function RiskPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; doctor?: string; range?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user.role, "risk")) redirect("/today");

  const sp = await searchParams;
  const band = ["high", "medium", "low"].includes(sp.band ?? "") ? sp.band! : "all";
  const doctorId = sp.doctor && sp.doctor !== "all" ? sp.doctor : "all";
  const range = sp.range === "tomorrow" ? "tomorrow" : sp.range === "all" ? "all" : "today";

  const doctors = listDoctors();
  const today = todayStr();
  const tomorrow = addDays(today, 1);

  let items = listUpcomingRisk(200);
  if (range === "today") items = items.filter((a) => a.start.startsWith(today));
  if (range === "tomorrow") items = items.filter((a) => a.start.startsWith(tomorrow));
  if (doctorId !== "all") items = items.filter((a) => a.doctorId === doctorId);
  if (band !== "all") items = items.filter((a) => a.riskBand === band);

  const high = items.filter((a) => a.riskBand === "high").length;
  const medium = items.filter((a) => a.riskBand === "medium").length;
  const low = items.filter((a) => a.riskBand === "low").length;

  const actionsToday = one<{ c: number }>(
    getDb(),
    "SELECT COUNT(*) AS c FROM reminders WHERE created_at LIKE ?",
    `${today}%`
  );

  function href(next: Partial<Record<string, string>>) {
    const params = new URLSearchParams();
    const merged = { band, doctor: doctorId, range, ...next };
    if (merged.band !== "all") params.set("band", merged.band);
    if (merged.doctor !== "all") params.set("doctor", merged.doctor);
    if (merged.range !== "today") params.set("range", merged.range);
    return `/risk${params.toString() ? `?${params.toString()}` : ""}`;
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">مركز مخاطر عدم الحضور</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">
            المواعيد القادمة مرتبة حسب احتمال الغياب، مع السبب الرئيسي والإجراء المقترح لكل موعد.
            النموذج لا يمنع الحجز — كل الإجراءات داعمة.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink-soft transition-colors hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5 rotate-180" />
          تقارير الغياب
        </Link>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatBox icon={<Siren className="h-4 w-4" />} label="خطورة مرتفعة" value={high} tone="rose" />
        <StatBox icon={<AlertTriangle className="h-4 w-4" />} label="خطورة متوسطة" value={medium} tone="amber" />
        <StatBox icon={<ShieldCheck className="h-4 w-4" />} label="خطورة منخفضة" value={low} tone="emerald" />
        <StatBox icon={<PhoneCall className="h-4 w-4" />} label="إجراءات اليوم" value={actionsToday?.c ?? 0} tone="sky" />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white px-3 py-2.5 shadow-card">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { value: "all", label: "الكل" },
            { value: "high", label: "مرتفعة" },
            { value: "medium", label: "متوسطة" },
            { value: "low", label: "منخفضة" },
          ].map((b) => (
            <Link
              key={b.value}
              href={href({ band: b.value })}
              className={cn(
                "rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                band === b.value ? "bg-brand-700 text-white" : "text-ink-soft hover:bg-slate-100"
              )}
            >
              {b.label}
            </Link>
          ))}
        </div>

        <span className="mx-1 hidden h-5 w-px bg-line sm:block" />

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { value: "today", label: "اليوم" },
            { value: "tomorrow", label: "غدًا" },
            { value: "all", label: "كل الأيام" },
          ].map((r) => (
            <Link
              key={r.value}
              href={href({ range: r.value })}
              className={cn(
                "rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                range === r.value ? "bg-brand-50 text-brand-800" : "text-ink-muted hover:bg-slate-100"
              )}
            >
              {r.label}
            </Link>
          ))}
        </div>

        <form method="get" action="/risk" className="ms-auto flex items-center gap-2">
          {band !== "all" && <input type="hidden" name="band" value={band} />}
          {range !== "today" && <input type="hidden" name="range" value={range} />}
          <select
            name="doctor"
            defaultValue={doctorId}
            className="h-8 rounded-lg border border-line bg-white px-2 text-[11px] text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="all">كل الأطباء</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button className="h-8 rounded-lg bg-brand-700 px-3 text-[11px] font-medium text-white hover:bg-brand-800">
            تطبيق
          </button>
        </form>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        {items.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" />}
            title="لا توجد مواعيد بهذه الفئة"
            hint="جرّب فلترًا آخر أو غيّر نطاق الأيام."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-right text-sm">
              <thead>
                <tr className="border-b border-line bg-slate-50/60 text-[10px] text-ink-muted">
                  <th className="px-4 py-2.5 font-medium">المريض</th>
                  <th className="px-4 py-2.5 font-medium">الطبيب</th>
                  <th className="px-4 py-2.5 font-medium">الموعد</th>
                  <th className="px-4 py-2.5 font-medium">الخطورة</th>
                  <th className="px-4 py-2.5 font-medium">السبب الرئيسي</th>
                  <th className="px-4 py-2.5 font-medium">الإجراء المقترح</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {items.slice(0, 60).map((a) => (
                  <tr key={a.id} className="transition-colors hover:bg-slate-50/50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <Avatar name={a.patientName ?? ""} size="sm" />
                        <div className="min-w-0">
                          <p className="max-w-[150px] truncate text-[11px] font-semibold text-ink">
                            {a.patientName}
                          </p>
                          <p className="text-[9px] text-ink-muted">{a.notes || "—"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: a.doctorColor }} />
                        <span className="text-[11px] text-ink-soft">{a.doctorName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-[11px] font-medium tabular text-ink">
                        {displayTimeAr(a.start.split(" ")[1])}
                      </p>
                      <p className="text-[9px] text-ink-muted">
                        {displayDateAr(a.start.split(" ")[0], { weekday: "short", day: "numeric", month: "short" })}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <RiskBadge band={a.riskBand} score={a.riskScore} />
                        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
                          <span
                            className={cn(
                              "block h-full rounded-full",
                              a.riskBand === "high"
                                ? "bg-rose-500"
                                : a.riskBand === "medium"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                            )}
                            style={{ width: `${a.riskScore}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="max-w-[180px] text-[10px] leading-relaxed text-ink-soft">
                        {primaryFactor(a.riskFactors)}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="max-w-[180px] text-[10px] leading-relaxed text-ink-muted">
                        {suggestedAction(a.riskBand)}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <RiskActionGroup appointmentId={a.id} compact />
                        <RiskDetail appointment={a} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[10px] leading-relaxed text-ink-muted">
        الإجراءات داعمة وليست عقابية: تذكير أقوى أو طلب تأكيد، ولا يُرفض الحجز بناءً على درجة الخطورة.
        القرار النهائي بشري، وكل إجراء يُسجَّل في سجل التدقيق.
      </p>
    </div>
  );
}

function StatBox({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: "rose" | "amber" | "emerald" | "sky";
}) {
  const tones = {
    rose: "bg-rose-50 text-rose-600",
    amber: "bg-amber-50 text-amber-600",
    emerald: "bg-emerald-50 text-emerald-600",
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
