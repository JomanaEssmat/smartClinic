import Link from "next/link";
import { redirect } from "next/navigation";
import { Users, MessageSquareText, Gauge, ScrollText, ShieldCheck, Database } from "lucide-react";
import { getCurrentUser, can, isProtectedDemoUser } from "@/lib/auth";
import { countAudit, getSetting, getThresholds, listAudit, listBranches, listDoctors, listUsers } from "@/lib/queries";
import { Avatar } from "@/components/ui/avatar";
import { UserRoleSelect } from "@/components/app/user-role-select";
import { AddUserButton, UserActions } from "@/components/app/user-admin";
import { TemplatesForm, ThresholdsForm } from "@/components/app/settings-forms";
import { ROLE_LABEL, relativeTimeAr } from "@/lib/format";
import { displayDateAr, todayStr } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DEFAULT_THRESHOLDS, MODEL_SUMMARY, MODEL_VERSION } from "@/lib/ml";

const MODEL_CARD_URL = "https://github.com/JomanaEssmat/smartClinic/blob/main/docs/model-card.md";

export const dynamic = "force-dynamic";

const TABS = [
  { id: "users", label: "المستخدمون والأدوار", icon: <Users className="h-3.5 w-3.5" /> },
  { id: "templates", label: "قوالب الرسائل", icon: <MessageSquareText className="h-3.5 w-3.5" /> },
  { id: "thresholds", label: "عتبات الخطورة", icon: <Gauge className="h-3.5 w-3.5" /> },
  { id: "audit", label: "سجل التدقيق", icon: <ScrollText className="h-3.5 w-3.5" /> },
];

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user.role, "settings")) redirect("/today");

  const sp = await searchParams;
  const tab = TABS.some((t) => t.id === sp.tab) ? sp.tab! : "users";
  const q = (sp.q ?? "").trim();

  const isAdmin = can(user.role, "users");
  const [users, doctors, branches, thresholds, templates, audit, auditCount] = await Promise.all([
    listUsers(),
    listDoctors(),
    listBranches(),
    getThresholds(),
    getSetting<Record<string, string>>("templates", {}),
    listAudit(60, q),
    countAudit(),
  ]);

  function tabHref(id: string) {
    return `/settings?tab=${id}`;
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-ink">الإعدادات والإدارة</h1>
        <p className="mt-1 text-sm text-ink-muted">
          الأدوار والصلاحيات، قوالب التواصل، عتبات النموذج، وسجل التدقيق الكامل.
        </p>
      </header>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={tabHref(t.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors",
              tab === t.id
                ? "border-brand-200 bg-brand-50 text-brand-800"
                : "border-line bg-white text-ink-soft hover:bg-slate-50"
            )}
          >
            {t.icon}
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "users" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">المستخدمون</h2>
                <p className="text-[11px] text-ink-muted">
                  {isAdmin
                    ? "كل تغيير يُسجَّل في سجل التدقيق. إيقاف حساب أو تغيير كلمة مروره يسجّل خروجه من كل الأجهزة."
                    : "إدارة المستخدمين متاحة لمدير النظام فقط."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-ink-soft">
                  {users.length} مستخدمين
                </span>
                {isAdmin && (
                  <AddUserButton
                    doctors={doctors.map((d) => ({ id: d.id, name: d.name }))}
                    branches={branches.map((b) => ({ id: b.id, name: b.name }))}
                  />
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-right text-sm">
                <thead>
                  <tr className="border-b border-line bg-slate-50/60 text-[10px] text-ink-muted">
                    <th className="px-4 py-2.5 font-medium">المستخدم</th>
                    <th className="px-4 py-2.5 font-medium">البريد</th>
                    <th className="px-4 py-2.5 font-medium">الطبيب المرتبط</th>
                    <th className="px-4 py-2.5 font-medium">الدور</th>
                    <th className="px-4 py-2.5 font-medium">الحالة</th>
                    {isAdmin && <th className="px-4 py-2.5 font-medium">إجراءات</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {users.map((u) => {
                    const locked = u.id === user.id || isProtectedDemoUser(u.id);
                    return (
                    <tr key={u.id} className={cn("hover:bg-slate-50/60", !u.active && "opacity-60")}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <Avatar name={u.name} color={u.avatarColor} size="sm" />
                          <span className="text-xs font-semibold text-ink">{u.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-ink-soft" dir="ltr">
                        {u.email}
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-ink-muted">
                        {u.doctorId
                          ? doctors.find((d) => d.id === u.doctorId)?.name ?? "—"
                          : "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <UserRoleSelect userId={u.id} role={u.role} disabled={locked || !isAdmin} />
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-medium",
                            u.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-ink-muted"
                          )}
                        >
                          {u.active ? "نشط" : "موقوف"}
                        </span>
                        {isProtectedDemoUser(u.id) && (
                          <span className="ms-1.5 text-[9px] text-ink-muted">حساب تجريبي محمي</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-2.5">
                          <UserActions userId={u.id} name={u.name} active={u.active} disabled={locked} />
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(ROLE_LABEL).map(([role, label]) => (
              <div key={role} className="rounded-2xl border border-line bg-white p-3.5 shadow-card">
                <p className="text-xs font-semibold text-ink">{label}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-ink-muted">
                  {role === "admin" && "إعدادات النظام، المستخدمون، سجل التدقيق"}
                  {role === "manager" && "التحليلات، التقارير، سياسات الإجراءات"}
                  {role === "reception" && "المرضى والمواعيد، بدون تحليلات حساسة"}
                  {role === "doctor" && "جدوله ومرضاه فقط"}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "templates" && <TemplatesForm initial={templates} />}
      {tab === "thresholds" && (
        <div className="space-y-4">
          <ThresholdsForm initial={thresholds} />
          <ModelInfo />
        </div>
      )}

      {tab === "audit" && (
        <div className="rounded-2xl border border-line bg-white shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">سجل التدقيق</h2>
              <p className="text-[11px] text-ink-muted">
                كل قراءة أو تعديل لبيانات مريض يُسجَّل: من، ماذا، ومتى.
              </p>
            </div>
            <form method="get" action="/settings" className="flex items-center gap-2">
              <input type="hidden" name="tab" value="audit" />
              <input
                name="q"
                defaultValue={q}
                placeholder="ابحث في السجل…"
                className="h-8 rounded-lg border border-line bg-white px-2.5 text-[11px] focus:border-brand-500 focus:outline-none"
              />
              <button className="h-8 rounded-lg bg-brand-700 px-3 text-[11px] font-medium text-white">
                بحث
              </button>
            </form>
          </div>
          <div className="max-h-[68vh] divide-y divide-line/70 overflow-y-auto">
            {audit.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-ink-muted">لا توجد سجلات مطابقة.</p>
            ) : (
              audit.map((log) => (
                <div key={log.id} className="flex flex-wrap items-start gap-3 px-4 py-2.5">
                  <Avatar name={log.actorName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] text-ink">
                      <span className="font-semibold">{log.actorName}</span>
                      <span className="text-ink-muted"> · {log.action}</span>
                    </p>
                    <p className="mt-0.5 text-[10px] text-ink-muted">{log.details}</p>
                  </div>
                  <div className="text-end">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-medium text-ink-soft">
                      {log.entity}
                    </span>
                    <p className="mt-1 text-[9px] tabular text-ink-muted">{relativeTimeAr(log.createdAt)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <InfoTile icon={<ShieldCheck className="h-4 w-4" />} label="الامتداد" value="قانون 151/2020" sub="مصمم بما يتوافق مع المبادئ — ليس اعتمادًا" />
        <InfoTile
          icon={<Database className="h-4 w-4" />}
          label="النموذج"
          value={MODEL_VERSION}
          sub={`مدرّب على ${MODEL_SUMMARY.appointments.toLocaleString("en")} موعد حقيقي · ROC-AUC ${MODEL_SUMMARY.rocAuc.toFixed(2)}`}
        />
        <InfoTile
          icon={<ScrollText className="h-4 w-4" />}
          label="آخر تدقيق"
          value={displayDateAr(todayStr(), { day: "numeric", month: "short" })}
          sub={`${auditCount} سجلًا متاحًا`}
        />
      </div>
    </div>
  );
}

function ModelInfo() {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
      <h2 className="text-sm font-semibold text-ink">عن نموذج التوقع ({MODEL_VERSION})</h2>
      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
        انحدار لوجستي مدرّب على {MODEL_SUMMARY.appointments.toLocaleString("en")} موعد من بيانات عامة حقيقية، ومُختبر على
        أحدث مواعيد لم يرها أثناء التدريب. يعتمد على مدة الحجز المسبق وسجل حضور المريض فقط — بدون سن أو نوع أو بيانات طبية.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-4">
        <Metric label="ROC-AUC" value={MODEL_SUMMARY.rocAuc.toFixed(2)} hint="0.5 = تخمين عشوائي" />
        <Metric label="PR-AUC" value={MODEL_SUMMARY.prAuc.toFixed(2)} hint={`مقابل ${MODEL_SUMMARY.baseRate.toFixed(2)} بدون نموذج`} />
        <Metric
          label="أعلى 20% خطورة"
          value={pct(MODEL_SUMMARY.top20Recall)}
          hint={`من حالات الغياب · دقة ${pct(MODEL_SUMMARY.top20Precision)}`}
        />
        <Metric label="خطأ المعايرة" value={`${(MODEL_SUMMARY.ece * 100).toFixed(1)} نقطة`} hint="النسبة المعروضة قريبة من الواقع" />
      </div>
      <p className="mt-3 text-[10px] leading-relaxed text-ink-muted">
        العتبات الافتراضية: مرتفع = أخطر 10% من المواعيد (≥ {DEFAULT_THRESHOLDS.high}%)، متوسط = الـ 20% التالية (≥{" "}
        {DEFAULT_THRESHOLDS.medium}%). البيانات من عيادات عامة في البرازيل، لذلك يجب قياس الأداء على بيانات العيادة قبل الاعتماد
        عليه.{" "}
        <a href={MODEL_CARD_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">
          بطاقة النموذج الكاملة
        </a>
      </p>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl bg-slate-50/80 px-3 py-2">
      <p className="text-[10px] text-ink-muted">{label}</p>
      <p className="text-base font-bold tabular text-ink">{value}</p>
      <p className="text-[9px] text-ink-muted">{hint}</p>
    </div>
  );
}

function InfoTile({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-line bg-white p-3.5 shadow-card">
      <div className="flex items-center gap-2 text-brand-700">
        {icon}
        <p className="text-[10px] font-medium text-ink-muted">{label}</p>
      </div>
      <p className="mt-1.5 text-sm font-bold text-ink">{value}</p>
      <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">{sub}</p>
    </div>
  );
}
