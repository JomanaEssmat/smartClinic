import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { scoreNoShow } from "@/lib/ml";
import { getSetting, getDb } from "@/lib/db";
import { DEFAULT_THRESHOLDS } from "@/lib/ml";
import type { Channel, VisitType } from "@/lib/types";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "book")) {
    return NextResponse.json({ ok: false, error: "غير مصرح" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ ok: false, error: "بيانات ناقصة" }, { status: 400 });

  const thresholds = getSetting(getDb(), "thresholds", DEFAULT_THRESHOLDS);

  const result = scoreNoShow(
    {
      leadDays: Number(body.leadDays ?? 0),
      dayOfWeek: Number(body.dayOfWeek ?? 0),
      hour: Number(body.hour ?? 10),
      visitType: (body.visitType as VisitType) ?? "followup",
      channel: (body.channel as Channel) ?? "whatsapp",
      reschedules: Number(body.reschedules ?? 0),
      priorNoShowRate: Number(body.priorNoShowRate ?? 0),
      totalVisits: Number(body.totalVisits ?? 0),
      daysSinceLastVisit: body.daysSinceLastVisit ?? null,
      doctorNoShowRate: Number(body.doctorNoShowRate ?? 0.15),
      confirmed: Boolean(body.confirmed ?? false),
      remindersSent: Number(body.remindersSent ?? 0),
    },
    thresholds
  );

  return NextResponse.json({ ok: true, result });
}
