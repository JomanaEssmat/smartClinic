import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  CalendarRange,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { listAppointments, listDoctors } from "@/lib/queries";
import {
  addDays,
  isValidDate,
  displayDateAr,
  displayTimeAr,
  slotsForDay,
  todayStr,
  weekdayOf,
} from "@/lib/time";
import { AppointmentCard } from "@/components/app/appointment-card";
import { BookingLauncher } from "@/components/app/booking-launcher";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5]; // Saturday → Friday
const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const sp = await searchParams;
  const view = sp.view === "week" ? "week" : "day";
  const date =
    sp.date && isValidDate(sp.date) ? sp.date : todayStr();
  const doctors = (await listDoctors()).filter(
    (d) => user.role !== "doctor" || d.id === user.doctorId
  );

  const appointments = (
    await listAppointments({
      from: `${addDays(date, -7)} 00:00`,
      to: `${addDays(date, 7)} 23:59`,
      doctorId: user.role === "doctor" ? user.doctorId ?? "__none__" : undefined,
    })
  ).filter((a) => user.role !== "doctor" || a.doctorId === user.doctorId);

  const isToday = date === todayStr();
  const dayAppointments = appointments.filter((a) => a.start.startsWith(date));

  const weekStart = addDays(date, -((weekdayOf(date) + 1) % 7));
  const weekDays = DAY_ORDER.map((_, i) => addDays(weekStart, i));

  function nav(d: string, v = view) {
    return `/appointments?view=${v}&date=${d}`;
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">التقويم</h1>
          <p className="mt-1 text-sm text-ink-muted">
            عرض المواعيد والأوقات المتاحة حسب الطبيب — تعارض المواعيد ممنوع تلقائيًا.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-line bg-white p-1">
            <Link
              href={nav(date, "day")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                view === "day" ? "bg-brand-50 text-brand-800" : "text-ink-muted hover:text-ink"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              يوم
            </Link>
            <Link
              href={nav(date, "week")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                view === "week" ? "bg-brand-50 text-brand-800" : "text-ink-muted hover:text-ink"
              )}
            >
              <CalendarRange className="h-3.5 w-3.5" />
              أسبوع
            </Link>
          </div>
          <BookingLauncher doctors={doctors} />
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={nav(addDays(date, view === "week" ? -7 : -1))}
            className="rounded-xl border border-line bg-white p-2 text-ink-soft transition-colors hover:bg-slate-50"
            aria-label="السابق"
          >
            <ChevronRight className="h-4 w-4" />
          </Link>
          <Link
            href={nav(addDays(date, view === "week" ? 7 : 1))}
            className="rounded-xl border border-line bg-white p-2 text-ink-soft transition-colors hover:bg-slate-50"
            aria-label="التالي"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold text-ink">
            {view === "week"
              ? `${displayDateAr(weekStart, { day: "numeric", month: "short" })} — ${displayDateAr(weekDays[6], { day: "numeric", month: "short" })}`
              : displayDateAr(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </span>
          {!isToday && (
            <Link
              href={nav(todayStr())}
              className="rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700"
            >
              اليوم
            </Link>
          )}
        </div>
        <span className="text-[11px] text-ink-muted">
          {view === "day"
            ? `${dayAppointments.length} موعدًا في هذا اليوم`
            : `${appointments.length} موعدًا في هذا الأسبوع`}
        </span>
      </div>

      {view === "day" ? (
        <div className="flex gap-4 overflow-x-auto pb-3 xl:h-[calc(100vh_-_310px)]">
          {doctors.map((doctor) => {
            const slots = slotsForDay(doctor.schedule, weekdayOf(date), doctor.durationMin);
            const column = appointments.filter(
              (a) => a.doctorId === doctor.id && a.start.startsWith(date)
            );
            const bookedCount = column.filter((a) => a.status !== "cancelled").length;
            return (
              <div key={doctor.id} className="flex w-[272px] shrink-0 flex-col xl:h-full xl:min-h-0">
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
                      {bookedCount}/{slots.length}
                    </span>
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto rounded-b-2xl border border-line bg-slate-50/50 p-2">
                  {slots.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line bg-white px-3 py-8 text-center text-[11px] text-ink-muted">
                      إجازة لهذا الطبيب في هذا اليوم
                    </div>
                  ) : (
                    slots.map((time) => {
                      const appt = column.find((a) => a.start === `${date} ${time}`);
                      if (appt) {
                        return <AppointmentCard key={appt.id} appointment={appt} />;
                      }
                      return (
                        <div
                          key={time}
                          className="flex items-center justify-between rounded-lg border border-dashed border-line bg-white/70 px-2.5 py-2.5"
                        >
                          <span className="text-[10px] font-medium tabular text-ink-muted">
                            {displayTimeAr(time)}
                          </span>
                          <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-600">
                            متاح
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-3 xl:h-[calc(100vh_-_310px)]">
          {weekDays.map((day) => {
            const dayAppts = appointments.filter((a) => a.start.startsWith(day));
            const isWeekend = weekdayOf(day) === 5;
            return (
              <div key={day} className="flex w-[228px] shrink-0 flex-col xl:h-full xl:min-h-0">
                <div
                  className={cn(
                    "rounded-t-2xl border border-b-0 px-3 py-2.5",
                    day === todayStr()
                      ? "border-brand-200 bg-brand-50"
                      : "border-line bg-white",
                    isWeekend && "opacity-90"
                  )}
                >
                  <p
                    className={cn(
                      "text-[10px] font-medium",
                      day === todayStr() ? "text-brand-700" : "text-ink-muted"
                    )}
                  >
                    {DAY_NAMES[weekdayOf(day)]}
                  </p>
                  <p className="text-sm font-bold tabular text-ink">
                    {displayDateAr(day, { day: "numeric", month: "short" })}
                  </p>
                </div>
                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto rounded-b-2xl border border-line bg-slate-50/50 p-2">
                  {dayAppts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line bg-white px-3 py-6 text-center text-[10px] text-ink-muted">
                      لا توجد مواعيد
                    </div>
                  ) : (
                    dayAppts.map((a) => <AppointmentCard key={a.id} appointment={a} compact />)
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-ink-muted">
        الأوقات المعروضة تعتمد على جدول كل طبيب ومدة الكشف. المواعيد الملغاة تُحرر الوقت، ويمكن عرضه على قائمة الانتظار.
      </p>
    </div>
  );
}
