import Link from "next/link";
import { redirect } from "next/navigation";
import {
  TrendingDown,
  TrendingUp,
  Gauge,
  Timer,
  BellRing,
  Download,
  Lightbulb,
  AlertTriangle,
  CheckCircle2,
  Info,
} from "lucide-react";
import { getCurrentUser, can } from "@/lib/auth";
import { getDashboard, listBranches, listDoctors } from "@/lib/queries";
import { TrendChart, UtilizationChart, Heatmap } from "@/components/app/charts";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; branch?: string; doctor?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user.role, "analytics")) redirect("/today");

  const sp = await searchParams;
  const days = sp.days === "30" ? 30 : 7;
  const branchId = sp.branch && sp.branch !== "all" ? sp.branch : "all";
  const doctorId = sp.doctor && sp.doctor !== "all" ? sp.doctor : "all";

  const [data, doctors, branches] = await Promise.all([
    getDashboard(days, branchId, doctorId),
    listDoctors(),
    listBranches(),
  ]);

  const delta = (data.kpis.noShowRate - data.kpis.noShowRatePrev) * 100;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">التقارير والتحليلات</h1>
          <p className="mt-1 text-sm text-ink-muted">
            نسبة عدم الحضور، استغلال المواعيد، والأنماط المرتبطة بالغياب — من بيانات العيادة الفعلية.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/api/dashboard/export?days=${days}&branch=${branchId}&doctor=${doctorId}`}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            تصدير CSV
          </Link>
        </div>
      </header>

      <form
        method="get"
        action="/dashboard"
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-card"
      >
        <div>
          <label className="mb-1 block text-[10px] font-medium text-ink-muted">الفترة</label>
          <select
            name="days"
            defaultValue={String(days)}
            className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="7">آخر 7 أيام</option>
            <option value="30">آخر 30 يومًا</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium text-ink-muted">الفرع</label>
          <select
            name="branch"
            defaultValue={branchId}
            className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="all">كل الفروع</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium text-ink-muted">الطبيب</label>
          <select
            name="doctor"
            defaultValue={doctorId}
            className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="all">كل الأطباء</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <button className="h-9 rounded-lg bg-brand-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-800">
          تطبيق الفلاتر
        </button>
      </form>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          label="نسبة عدم الحضور"
          value={`${(data.kpis.noShowRate * 100).toFixed(1)}%`}
          sub={`${data.kpis.noShowCount} من ${data.kpis.appointmentsCount} موعدًا`}
          icon={<TrendingDown className="h-5 w-5" />}
          delta={{
            value: delta,
            goodWhenDown: true,
            label: "نقطة مئوية",
          }}
          tone="rose"
        />
        <KpiCard
          label="استغلال المواعيد"
          value={`${Math.round(data.kpis.utilization * 100)}%`}
          sub="من إجمالي الأوقات المتاحة"
          icon={<Gauge className="h-5 w-5" />}
          tone="brand"
        />
        <KpiCard
          label="متوسط الانتظار"
          value={`${Math.round(data.kpis.avgWait)} د`}
          sub="من الوصول إلى بدء الكشف"
          icon={<Timer className="h-5 w-5" />}
          tone="sky"
        />
        <KpiCard
          label="نسبة تأكيد التذكيرات"
          value={`${Math.round(data.kpis.confirmRate * 100)}%`}
          sub="بعد إرسال تذكير واحد على الأقل"
          icon={<BellRing className="h-5 w-5" />}
          tone="emerald"
        />
      </div>

      <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">اتجاه نسبة الغياب اليومية</h2>
            <p className="text-[11px] text-ink-muted">
              آخر {days} يومًا — يشمل المواعيد المكتملة فقط (حضور + غياب)
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-ink-soft">
            متوسط الفترة: {(data.kpis.noShowRate * 100).toFixed(1)}%
          </span>
        </div>
        <TrendChart data={data.trend} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <h2 className="text-sm font-semibold text-ink">خريطة الغياب: اليوم × الساعة</h2>
          <p className="mb-3 text-[11px] text-ink-muted">
            آخر 30 يومًا — الرقم يمثل نسبة الغياب لكل توقيت.
          </p>
          <Heatmap data={data.heat} />
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-ink">ذكاء أعمال مقترح</h2>
          </div>
          {data.insights.map((insight) => (
            <div
              key={insight.id}
              className={cn(
                "rounded-2xl border p-3.5",
                insight.tone === "warning"
                  ? "border-amber-100 bg-amber-50/50"
                  : insight.tone === "positive"
                    ? "border-emerald-100 bg-emerald-50/50"
                    : "border-sky-100 bg-sky-50/50"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-ink">{insight.title}</p>
                <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold tabular text-ink-soft">
                  {insight.metric}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">{insight.body}</p>
              <p className="mt-2 flex items-start gap-1 text-[10px] font-medium text-ink-muted">
                {insight.tone === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                ) : insight.tone === "positive" ? (
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                ) : (
                  <Info className="mt-0.5 h-3 w-3 shrink-0 text-sky-500" />
                )}
                {insight.action}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <h2 className="text-sm font-semibold text-ink">استغلال المواعيد حسب الطبيب</h2>
          <p className="mb-3 text-[11px] text-ink-muted">
            المواعيد المحجوزة مقابل الطاقة الاستيعابية خلال الفترة.
          </p>
          <UtilizationChart data={data.doctors} />
        </div>

        <div className="rounded-2xl border border-line bg-white shadow-card">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">تفاصيل الأطباء</h2>
          </div>
          <div className="divide-y divide-line/70">
            {data.doctors.map((d) => (
              <div key={d.doctorId} className="flex items-center gap-3 px-4 py-2.5">
                <Avatar name={d.name} color={d.color} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-ink">{d.name}</p>
                  <p className="truncate text-[9px] text-ink-muted">{d.specialty}</p>
                </div>
                <div className="text-end">
                  <p className="text-xs font-bold tabular text-ink">{Math.round(d.rate * 100)}%</p>
                  <p className="text-[9px] tabular text-ink-muted">
                    {d.booked}/{d.capacity}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-ink-muted">
        تُحسب النسب على المواعيد التي اكتمل موعدها الزمني. البيانات المعروضة تجريبية لأغراض العرض، وتُحدَّث
        تلقائيًا مع كل موعد جديد.
      </p>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  tone,
  delta,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  tone: "rose" | "brand" | "sky" | "emerald";
  delta?: { value: number; goodWhenDown: boolean; label: string };
}) {
  const tones = {
    rose: "bg-rose-50 text-rose-600",
    brand: "bg-brand-50 text-brand-700",
    sky: "bg-sky-50 text-sky-600",
    emerald: "bg-emerald-50 text-emerald-600",
  };
  const improving = delta ? (delta.goodWhenDown ? delta.value <= 0 : delta.value >= 0) : true;
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] text-ink-muted">{label}</p>
          <p className="mt-1 text-2xl font-bold leading-none tabular text-ink">{value}</p>
        </div>
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tones[tone])}>
          {icon}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {delta && (
          <span
            title="مقارنة بالفترة السابقة"
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular",
              improving ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
            )}
          >
            {delta.value <= 0 ? (
              <TrendingDown className="h-3 w-3" />
            ) : (
              <TrendingUp className="h-3 w-3" />
            )}
            {Math.abs(delta.value).toFixed(1)} {delta.label}
          </span>
        )}
        <span className="text-[10px] text-ink-muted">{sub}</span>
      </div>
    </div>
  );
}
