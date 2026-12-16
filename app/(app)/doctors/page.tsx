import { redirect } from "next/navigation";
import { Stethoscope, Clock, MapPin, CalendarDays, Gauge } from "lucide-react";
import { getCurrentUser, can } from "@/lib/auth";
import { listAppointments, listBranches, listDoctors } from "@/lib/queries";
import { addDays, displayDateAr, displayTimeAr, slotsForDay, todayStr, weekdayOf } from "@/lib/time";
import { Avatar } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/misc";
import { DoctorDialogButton } from "@/components/app/doctor-dialog";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];
const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export default async function DoctorsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [allDoctors, branches] = await Promise.all([listDoctors(), listBranches()]);
  const doctors = allDoctors.filter((d) => user.role !== "doctor" || d.id === user.doctorId);
  const today = todayStr();
  const canManage = can(user.role, "settings");

  const weekStart = addDays(today, -((weekdayOf(today) + 1) % 7));
  const [weekAppointments, todayAll] = await Promise.all([
    listAppointments({
      from: `${weekStart} 00:00`,
      to: `${addDays(weekStart, 6)} 23:59`,
    }),
    listAppointments({ date: today }),
  ]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">
            {user.role === "doctor" ? "جدولي" : "الأطباء والجداول"}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            ملف كل طبيب، جدول عمله الأسبوعي، ونسبة استغلال المواعيد خلال آخر 7 أيام.
          </p>
        </div>
        {canManage && <DoctorDialogButton branches={branches} />}
      </header>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {doctors.map((doctor) => {
          const todayAppts = todayAll.filter((a) => a.doctorId === doctor.id);
          const remaining = todayAppts.filter((a) =>
            ["booked", "confirmed", "arrived", "in_consultation"].includes(a.status)
          ).length;
          const slotsToday = slotsForDay(doctor.schedule, weekdayOf(today), doctor.durationMin).length;
          const weekAppts = weekAppointments.filter(
            (a) => a.doctorId === doctor.id && a.status !== "cancelled"
          );
          let capacity = 0;
          for (let i = 0; i < 7; i++) {
            capacity += slotsForDay(doctor.schedule, weekdayOf(addDays(weekStart, i)), doctor.durationMin).length;
          }
          const utilization = capacity ? weekAppts.length / capacity : 0;
          const branch = branches.find((b) => b.id === doctor.branchId);

          return (
            <div key={doctor.id} className="rounded-2xl border border-line bg-white p-4 shadow-card">
              <div className="flex items-start gap-3">
                <Avatar name={doctor.name} color={doctor.color} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{doctor.name}</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{doctor.specialty}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {doctor.room}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Stethoscope className="h-3 w-3" />
                      {branch?.name ?? "—"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {doctor.durationMin} دقيقة/كشف
                    </span>
                  </div>
                </div>
                {canManage && <DoctorDialogButton doctor={doctor} branches={branches} />}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/70 pt-3">
                <Mini label="مواعيد اليوم" value={`${todayAppts.length}/${slotsToday}`} />
                <Mini label="متبقي اليوم" value={remaining} />
                <Mini label="حد اليوم" value={doctor.maxPerDay} />
              </div>

              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="flex items-center gap-1 text-ink-muted">
                    <Gauge className="h-3 w-3" />
                    استغلال الأسبوع
                  </span>
                  <span className="font-semibold tabular text-ink">{Math.round(utilization * 100)}%</span>
                </div>
                <Progress value={utilization * 100} tone={utilization > 0.85 ? "warning" : "brand"} />
              </div>

              <div className="mt-3 flex items-center gap-1.5 text-[10px] text-ink-muted">
                <CalendarDays className="h-3 w-3" />
                {Object.keys(doctor.schedule).length} أيام عمل أسبوعيًا
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-line bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">جدول العمل الأسبوعي</h2>
            <p className="text-[11px] text-ink-muted">ساعات العمل المعتمدة لكل طبيب — تُستخدم لحساب الأوقات المتاحة.</p>
          </div>
          <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[10px] font-semibold text-brand-700">
            الأسبوع: {displayDateAr(weekStart, { day: "numeric", month: "short" })} —{" "}
            {displayDateAr(addDays(weekStart, 6), { day: "numeric", month: "short" })}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-right text-xs">
            <thead>
              <tr className="border-b border-line bg-slate-50/60 text-[10px] text-ink-muted">
                <th className="px-4 py-2.5 font-medium">الطبيب</th>
                {DAY_ORDER.map((d) => (
                  <th key={d} className="px-3 py-2.5 text-center font-medium">
                    {DAY_NAMES[d]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {doctors.map((doctor) => (
                <tr key={doctor.id}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: doctor.color }} />
                      <span className="text-[11px] font-semibold text-ink">{doctor.name}</span>
                    </div>
                  </td>
                  {DAY_ORDER.map((d) => {
                    const win = doctor.schedule[String(d)];
                    return (
                      <td key={d} className="px-3 py-2.5 text-center">
                        {win ? (
                          <span
                            className={cn(
                              "inline-block rounded-lg px-2 py-1 text-[10px] tabular",
                              weekdayOf(today) === d
                                ? "bg-brand-50 font-semibold text-brand-800"
                                : "bg-slate-50 text-ink-soft"
                            )}
                          >
                            {displayTimeAr(win.start)} — {displayTimeAr(win.end)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-ink-muted/60">إجازة</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50/80 px-2 py-1.5">
      <p className="text-[9px] text-ink-muted">{label}</p>
      <p className="text-sm font-bold tabular text-ink">{value}</p>
    </div>
  );
}
