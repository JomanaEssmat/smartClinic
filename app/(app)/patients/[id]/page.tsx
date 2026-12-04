import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDb, one } from "@/lib/db";
import { getPatient, listAppointments, listDoctors, logAction } from "@/lib/queries";
import { nowStamp, todayStr } from "@/lib/time";
import { PatientProfile } from "@/components/app/patient-profile";

export const dynamic = "force-dynamic";

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const patient = getPatient(id);
  if (!patient) notFound();

  if (user.role === "doctor") {
    const allowed = one(
      getDb(),
      "SELECT id FROM appointments WHERE patient_id = ? AND doctor_id = ? LIMIT 1",
      id,
      user.doctorId
    );
    if (!allowed) {
      logAction(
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

  logAction(user.id, user.name, user.role, "عرض ملف مريض", "patient", id, `عرض ملف ${patient.name}`);

  const visits = listAppointments({ patientId: id, to: `${todayStr()} 23:59` }).filter((a) =>
    ["completed", "no_show", "cancelled"].includes(a.status)
  );
  const upcoming = listAppointments({
    patientId: id,
    from: nowStamp(),
    statuses: ["booked", "confirmed"],
  });

  return (
    <PatientProfile
      patient={patient}
      visits={visits}
      upcoming={upcoming}
      doctors={listDoctors()}
    />
  );
}
