import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Users, UserCheck, UserX, Clock, ShieldAlert, ListTodo, ChevronLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import {
  getTodayStats,
  listAppointments,
  listDoctors,
  listWaitlist,
} from "@/lib/queries";
import { addDays, displayDateAr, displayTimeAr, greetingAr, todayStr } from "@/lib/time";
import { AppointmentCard } from "@/components/app/appointment-card";
import { BookingLauncher } from "@/components/app/booking-launcher";
import { RiskActionGroup } from "@/components/app/risk-actions";
import { StatCard } from "@/components/app/stat-card";
import { RiskBadge } from "@/components/ui/risk-badge";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/misc";
import { can } from "@/lib/auth";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const today = todayStr();
  const [allDoctors, allToday, waitlist, todayStats] = await Promise.all([
    listDoctors(),
    listAppointments({ date: today }),
    listWaitlist(),
    getTodayStats(),
  ]);
  const doctors = allDoctors.filter(
    (d) => user.role !== "doctor" || d.id === user.doctorId
  );
  const appointments = allToday.filter(
    (a) => user.role !== "doctor" || a.doctorId === user.doctorId
  );
  const isDoctor = user.role === "doctor";
  const stats = isDoctor
    ? {
        total: appointments.filter((a) => a.status !== "cancelled").length,
        arrived: appointments.filter((a) => ["arrived", "in_consultation"].includes(a.status)).length,
        noShow: appointments.filter((a) => a.status === "no_show").length,
        remaining: appointments.filter((a) => ["booked", "confirmed"].includes(a.status)).length,
        completed: appointments.filter((a) => a.status === "completed").length,
      }
    : todayStats;

  const needsFollowUp = appointments
    .filter(
      (a) =>
        a.riskBand === "high" &&
        (a.status === "booked" || a.status === "confirmed")
    )
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 6);

  const firstName = user.name.replace(/^د\.\s*/, "").split(" ")[0];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            {greetingWord()}، {firstName}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-ink">{isDoctor ? "جدول اليوم" : "لوحة اليوم"}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
            <CalendarDays className="h-4 w-4" />
            {displayDateAr(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isDoctor && <BookingLauncher doctors={doctors} />}
          <Link
            href="/appointments"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-slate-50"
          >
            <CalendarDays className="h-4 w-4" />
            التقويم الكامل
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="مواعيد اليوم"
          value={stats.total}
          sub={isDoctor ? "جدولك لليوم" : `${doctors.length} أطباء في الفرع`}
          icon={<Users className="h-5 w-5" />}
          tone="brand"
        />
        <StatCard
          label="وصل / قيد الكشف"
          value={stats.arrived}
          sub="مرضى داخل العيادة الآن"
          icon={<UserCheck className="h-5 w-5" />}
          tone="sky"
        />
        <StatCard
          label="لم يحضر"
          value={stats.noShow}
          sub={stats.total ? `${Math.round((stats.noShow / stats.total) * 100)}% من مواعيد اليوم` : "لا يوجد حتى الآن"}
          icon={<UserX className="h-5 w-5" />}
          tone="rose"
        />
        <StatCard
          label="متبقي اليوم"
          value={stats.remaining}
          sub="مواعيد منتظرة"
          icon={<Clock className="h-5 w-5" />}
          tone="amber"
        />
      </div>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        {/* Board */}
        <section className="min-w-0 flex-1">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">مواعيد اليوم حسب الطبيب</h2>
            <span className="text-[11px] text-ink-muted">
              {appointments.length} موعدًا · {doctors.length} أطباء
            </span>
          </div>

          {doctors.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white">
              <EmptyState
                icon={<CalendarDays className="h-6 w-6" />}
                title="لا يوجد جدول اليوم"
                hint="لم يُسجّل أي طبيب في هذا الفرع بعد."
              />
            </div>
          ) : (
            <div className="flex gap-4 overflow-x-auto pb-3 xl:h-[calc(100vh_-_330px)]">
              {doctors.map((doctor) => {
                const column = appointments
                  .filter((a) => a.doctorId === doctor.id)
                  .sort((a, b) => a.start.localeCompare(b.start));
                const active = column.filter((a) =>
                  ["booked", "confirmed", "arrived", "in_consultation"].includes(a.status)
                ).length;
                return (
                  <div key={doctor.id} className={cn("flex shrink-0 flex-col xl:h-full xl:min-h-0", isDoctor ? "w-full max-w-5xl" : "w-[258px]")}>
                    <div className="rounded-t-2xl border border-b-0 border-line bg-white px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={doctor.name} color={doctor.color} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-ink">{doctor.name}</p>
                          <p className="truncate text-[10px] text-ink-muted">
                            {doctor.specialty} · {doctor.room}
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold tabular text-ink-soft">
                          {column.length}
                        </span>
                      </div>
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(100, (column.length / doctor.maxPerDay) * 100)}%`,
                            backgroundColor: doctor.color,
                          }}
                        />
                      </div>
                      <p className="mt-1 text-[9px] text-ink-muted">
                        {active} مواعيد نشطة · مدة الكشف {doctor.durationMin} دقيقة
                      </p>
                    </div>

                    <div className={cn("min-h-0 flex-1 overflow-y-auto rounded-b-2xl border border-line bg-slate-50/50 p-2", isDoctor ? "grid auto-rows-min grid-cols-1 content-start gap-2 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2")}>
                      {column.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-line bg-white px-3 py-6 text-center text-[11px] text-ink-muted">
                          لا توجد مواعيد لهذا الطبيب اليوم
                        </div>
                      ) : (
                        column.map((a) => <AppointmentCard key={a.id} appointment={a} />)
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Side panel */}
        {!isDoctor && (
        <aside className="w-full shrink-0 space-y-4 xl:w-80 xl:h-[calc(100vh_-_330px)] xl:overflow-y-auto xl:pe-1">
          <div className="rounded-2xl border border-line bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-500" />
                <h3 className="text-sm font-semibold text-ink">يحتاج متابعة الآن</h3>
              </div>
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                {needsFollowUp.length}
              </span>
            </div>
            <div className="max-h-[420px] divide-y divide-line/70 overflow-y-auto">
              {needsFollowUp.length === 0 ? (
                <EmptyState
                  icon={<ShieldAlert className="h-5 w-5" />}
                  title="لا توجد مواعيد عالية الخطورة"
                  hint="أي موعد ترتفع درجة خطورته سيظهر هنا فورًا."
                  className="py-8"
                />
              ) : (
                needsFollowUp.map((a) => (
                  <div key={a.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink">{a.patientName}</p>
                        <p className="mt-0.5 truncate text-[10px] text-ink-muted">
                          {displayTimeAr(a.start.split(" ")[1])} · {a.doctorName}
                        </p>
                      </div>
                      <RiskBadge band={a.riskBand} score={a.riskScore} />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <Link
                        href={`/patients/${a.patientId}`}
                        className="text-[10px] font-medium text-brand-700 hover:underline"
                      >
                        عرض الملف
                      </Link>
                      <RiskActionGroup appointmentId={a.id} compact />
                    </div>
                  </div>
                ))
              )}
            </div>
            {can(user.role, "risk") && (
              <Link
                href="/risk"
                className="flex items-center justify-center gap-1 rounded-b-2xl border-t border-line bg-slate-50/70 px-4 py-2.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-50"
              >
                فتح مركز المخاطر
                <ChevronLeft className="h-3.5 w-3.5 rotate-180" />
              </Link>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <ListTodo className="h-4 w-4 text-brand-600" />
                <h3 className="text-sm font-semibold text-ink">قائمة الانتظار</h3>
              </div>
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                {waitlist.length}
              </span>
            </div>
            <div className="divide-y divide-line/70">
              {waitlist.length === 0 ? (
                <EmptyState
                  icon={<ListTodo className="h-5 w-5" />}
                  title="قائمة الانتظار فارغة"
                  hint="عند إلغاء موعد، يُعرض الوقت تلقائيًا على المرضى المنتظرين."
                  className="py-8"
                />
              ) : (
                waitlist.slice(0, 5).map((w) => (
                  <div key={w.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar name={w.patientName ?? ""} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{w.patientName}</p>
                      <p className="truncate text-[10px] text-ink-muted">
                        {w.doctorName} · {relativeDay(w.preferredDate)} {w.preferredTime ? `· ${displayTimeAr(w.preferredTime)}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-amber-100 bg-amber-50 px-2 py-0.5 text-[9px] font-semibold text-amber-700">
                      بانتظار موعد
                    </span>
                  </div>
                ))
              )}
            </div>
            <p className="border-t border-line bg-slate-50/50 px-4 py-2 text-[10px] leading-relaxed text-ink-muted">
              عند إلغاء أي موعد، يمكن عرض الوقت على المرضى في قائمة الانتظار.
            </p>
          </div>
        </aside>
        )}
      </div>
    </div>
  );
}

function relativeDay(date: string): string {
  const today = todayStr();
  if (date === today) return "اليوم";
  if (date === addDays(today, 1)) return "غدًا";
  return displayDateAr(date, { day: "numeric", month: "short" });
}

function greetingWord(): string {
  return greetingAr();
}
