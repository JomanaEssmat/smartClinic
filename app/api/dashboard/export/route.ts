import { NextRequest } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { listAppointments } from "@/lib/queries";
import { addDays, todayStr } from "@/lib/time";
import { STATUS_LABEL, VISIT_LABEL, CHANNEL_LABEL, RISK_SHORT } from "@/lib/format";
import { jsonError, parseQuery } from "@/lib/http";
import { dashboardQuerySchema } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "analytics")) return jsonError("غير مصرح", 403);

  const parsed = parseQuery(req.nextUrl.searchParams, dashboardQuerySchema);
  if (!parsed.ok) return parsed.response;
  const { days, branch, doctor } = parsed.data;

  const from = addDays(todayStr(), -(days - 1));
  const appts = await listAppointments({
    from: `${from} 00:00`,
    to: `${todayStr()} 23:59`,
    branchId: branch !== "all" ? branch : undefined,
    doctorId: doctor !== "all" ? doctor : undefined,
  });

  const header = ["المريض", "الهاتف", "الطبيب", "التخصص", "التاريخ", "الوقت", "الحالة", "نوع الزيارة", "قناة الحجز", "درجة الخطورة", "الفئة", "عدد إعادة الجدولة", "مؤكد", "ملاحظات"];
  // Quote every cell, and neutralise values a spreadsheet would run as a formula.
  const escape = (v: string | number | null | undefined) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = appts.map((a) =>
    [
      a.patientName,
      a.patientPhone,
      a.doctorName,
      a.doctorSpecialty,
      a.start.slice(0, 10),
      a.start.slice(11, 16),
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

  const csv = "﻿" + [header.map(escape).join(","), ...rows].join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smartclinic-appointments-${todayStr()}.csv"`,
    },
  });
}
