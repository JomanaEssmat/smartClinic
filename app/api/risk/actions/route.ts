import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { logAction, recordRiskAction } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { riskActionSchema } from "@/lib/validation";

const ACTION_LABEL = {
  call: "مكالمة تأكيد",
  remind: "إرسال تذكير",
  waitlist: "إضافة لقائمة الانتظار",
  confirm: "تأكيد الموعد",
} as const;

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "risk")) return jsonError("غير مصرح لك بهذا الإجراء", 403);

  const parsed = await parseBody(req, riskActionSchema);
  if (!parsed.ok) return parsed.response;
  const { appointmentId, action } = parsed.data;

  const baseUrl = (process.env.APP_URL || req.nextUrl.origin).replace(/\/$/, "");
  const result = await recordRiskAction(appointmentId, action, { baseUrl });
  if (!result.ok) return jsonError(result.error, result.status);

  await logAction(
    user.id,
    user.name,
    user.role,
    ACTION_LABEL[action],
    "appointment",
    appointmentId,
    action === "remind"
      ? `تجهيز تذكير ${result.channel === "sms" ? "SMS" : "واتساب"} مع رابط تأكيد للمريض`
      : `تم تنفيذ «${ACTION_LABEL[action]}» من مركز المخاطر`
  );
  return NextResponse.json({ ok: true, messageUrl: result.messageUrl ?? null, message: result.message ?? null });
}
