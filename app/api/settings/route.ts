import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { getSetting, getThresholds, listUsers, logAction, setSetting } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { settingsUpdateSchema } from "@/lib/validation";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings")) return jsonError("غير مصرح", 403);

  const [thresholds, templates, users] = await Promise.all([
    getThresholds(),
    getSetting<Record<string, string>>("templates", {}),
    listUsers(),
  ]);
  return NextResponse.json({ ok: true, thresholds, templates, users });
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings")) return jsonError("غير مصرح لك بتعديل الإعدادات", 403);

  const parsed = await parseBody(req, settingsUpdateSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  if (body.type === "thresholds") {
    const { medium, high } = body.value;
    await setSetting("thresholds", { medium, high });
    await logAction(user.id, user.name, user.role, "تحديث عتبات الخطورة", "settings", "thresholds", `متوسط ${medium}% — مرتفع ${high}%`);
    return NextResponse.json({ ok: true });
  }

  if (body.type === "templates") {
    await setSetting("templates", body.value);
    await logAction(user.id, user.name, user.role, "تحديث قوالب الرسائل", "settings", "templates", "تعديل قوالب واتساب وSMS");
    return NextResponse.json({ ok: true });
  }

  return jsonError("نوع إعداد غير معروف", 400);
}
