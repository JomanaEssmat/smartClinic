import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { getSetting, getThresholds, listUsers, logAction, setSetting, updateUserRole } from "@/lib/queries";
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

  // Only an admin manages users and roles (a manager could otherwise promote anyone to admin).
  if (user.role !== "admin") return jsonError("تغيير الأدوار متاح لمدير النظام فقط", 403);
  const { userId, role } = body.value;
  if (userId === user.id) return jsonError("لا يمكنك تغيير دورك بنفسك", 400);
  const result = await updateUserRole(userId, role);
  if (!result.ok) return jsonError(result.error, result.status);
  await logAction(user.id, user.name, user.role, "تغيير دور مستخدم", "user", userId, `${result.name} ← ${role}`);
  return NextResponse.json({ ok: true });
}
