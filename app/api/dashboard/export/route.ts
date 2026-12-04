import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { listAppointments } from "@/lib/queries";
import { addDays, todayStr } from "@/lib/time";
import { STATUS_LABEL, VISIT_LABEL, CHANNEL_LABEL, RISK_SHORT } from "@/lib/format";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "analytics")) {
    return NextResponse.json({ ok: false, error: "غير مصرح" }, { status: 403 });
  }
  const sp = req.nextUrl.searchParams;
  const days = Math.min(90, Math.max(1, Number(sp.get("days") ?? 7)));
  const branchId = sp.get("branch") ?? "all";
  const doctorId = sp.get("doctor") ?? "all";

  const from = addDays(todayStr(), -(days - 1));
  const appts = listAppointments({ from: `${from} 00:00`, to: `${todayStr()} 23:59` })
    .filter((a) => branchId === "all" || a.branchId === branchId)
    .filter((a) => doctorId === "all" || a.doctorId === doctorId);

  const header = ["المريض", "الهاتف", "الطبيب", "التخصص", "التاريخ", "الوقت", "الحالة", "نوع الزيارة", "قناة الحجز", "درجة الخطورة", "الفئة", "عدد إعادة الجدولة", "مؤكد", "ملاحظات"];
  const escape = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = appts.map((a) =>
    [
      a.patientName,
      a.patientPhone,
      a.doctorName,
      a.doctorSpecialty,
      a.start.split(" ")[0],
      a.start.split(" ")[1],
      STATUS_LABEL[a.status],
      VISIT_LABEL[a.visitType],
      CHANNEL_LABEL[a.channel],
      a.riskScore,
      RISK_SHORT[a.riskBand],
      a.reschedules,
      a.confirmed ? "نعم" : "لا",
      a.notes,
    ]
      .map(escape)
      .join(",")
  );

  const csv = "\uFEFF" + [header.map(escape).join(","), ...rows].join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smartclinic-appointments-${todayStr()}.csv"`,
    },
  });
}
