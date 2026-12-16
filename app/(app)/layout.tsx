import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/app/app-shell";
import { listAppointments } from "@/lib/queries";
import { displayDateAr, todayStr } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const highRisk = (
    await listAppointments({
      date: todayStr(),
      statuses: ["booked", "confirmed"],
      doctorId: user.role === "doctor" ? user.doctorId ?? "__none__" : undefined,
    })
  )
    .filter((a) => a.riskBand === "high")
    .sort((a, b) => b.riskScore - a.riskScore);
  const alertCount = highRisk.length;
  const alerts = highRisk.slice(0, 5).map((a) => ({
      id: a.id,
      patientName: a.patientName ?? "",
      time: a.start.split(" ")[1],
      doctorName: a.doctorName ?? "",
      riskScore: a.riskScore,
    }));

  return (
    <AppShell user={user} dateLabel={displayDateAr(todayStr())} alerts={alerts} alertCount={alertCount}>
      {children}
    </AppShell>
  );
}
