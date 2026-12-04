import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { logAction, recordRiskAction } from "@/lib/queries";

const ACTION_LABEL: Record<string, string> = {
  call: "مكالمة تأكيد",
  remind: "إرسال تذكير",
  waitlist: "إضافة لقائمة الانتظار",
  confirm: "تأكيد الموعد",
};

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "risk")) {
    return NextResponse.json({ ok: false, error: "غير مصرح لك بهذا الإجراء" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const appointmentId = String(body?.appointmentId ?? "");
  const action = String(body?.action ?? "");
  if (!appointmentId || !ACTION_LABEL[action]) {
    return NextResponse.json({ ok: false, error: "إجراء غير صالح" }, { status: 400 });
  }

  const result = recordRiskAction(
    appointmentId,
    action as "call" | "remind" | "waitlist" | "confirm"
  );
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 409 });
  }

  logAction(
    user.id,
    user.name,
    user.role,
    ACTION_LABEL[action],
    "appointment",
    appointmentId,
    `تم تنفيذ «${ACTION_LABEL[action]}» من مركز المخاطر`
  );

  return NextResponse.json({ ok: true });
}
