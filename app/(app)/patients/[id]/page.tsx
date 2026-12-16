import { notFound, redirect } from "next/navigation";
import { getCurrentUser, can } from "@/lib/auth";
import { doctorHasPatient, getPatient, listAppointments, listDoctors, logAction } from "@/lib/queries";
import { nowStamp, todayStr } from "@/lib/time";
import { PatientProfile } from "@/components/app/patient-profile";

export const dynamic = "force-dynamic";

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const patient = await getPatient(id);
  if (!patient) notFound();

  if (user.role === "doctor") {
    const allowed = user.doctorId ? await doctorHasPatient(user.doctorId, id) : false;
    if (!allowed) {
      await logAction(
        user.id,
        user.name,
        user.role,
        "محاولة وصول مرفوضة",
        "patient",
        id,
        "محاولة عرض ملف مريض ليس من مرضى الطبيب"
      );
      redirect("/patients");
    }
  }

  await logAction(user.id, user.name, user.role, "عرض ملف مريض", "patient", id, `عرض ملف ${patient.name}`);

  const [visits, upcoming, doctors] = await Promise.all([
    listAppointments({
      patientId: id,
      to: `${todayStr()} 23:59`,
      statuses: ["completed", "no_show", "cancelled"],
    }),
    listAppointments({ patientId: id, from: nowStamp(), statuses: ["booked", "confirmed"] }),
    listDoctors(),
  ]);

  return (
    <PatientProfile
      patient={patient}
      visits={visits}
      upcoming={upcoming}
      doctors={doctors}
      canEdit={can(user.role, "book")}
    />
  );
}
