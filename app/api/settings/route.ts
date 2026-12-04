import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { getDb, getSetting, one, run, setSetting, all } from "@/lib/db";
import { logAction } from "@/lib/queries";
import { DEFAULT_THRESHOLDS } from "@/lib/ml";
import type { Role } from "@/lib/types";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });

  const db = getDb();
  const users = all<{
    id: string;
    name: string;
    email: string;
    role: Role;
    doctor_id: string | null;
  }>(db, "SELECT id, name, email, role, doctor_id FROM users ORDER BY id");

  return NextResponse.json({
    ok: true,
    thresholds: getSetting(db, "thresholds", DEFAULT_THRESHOLDS),
    templates: getSetting<Record<string, string>>(db, "templates", {}),
    users,
  });
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings")) {
    return NextResponse.json({ ok: false, error: "غير مصرح لك بتعديل الإعدادات" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const db = getDb();

  if (body?.type === "thresholds") {
    const medium = Number(body.value?.medium);
    const high = Number(body.value?.high);
    if (!Number.isFinite(medium) || !Number.isFinite(high) || medium < 5 || high <= medium || high > 95) {
      return NextResponse.json({ ok: false, error: "قيم العتبات غير صالحة" }, { status: 400 });
    }
    setSetting(db, "thresholds", { medium, high });
    logAction(user.id, user.name, user.role, "تحديث عتبات الخطورة", "settings", "thresholds", `متوسط ${medium}% — مرتفع ${high}%`);
    return NextResponse.json({ ok: true });
  }

  if (body?.type === "templates") {
    const templates = body.value as Record<string, string>;
    if (!templates || typeof templates !== "object") {
      return NextResponse.json({ ok: false, error: "قالب غير صالح" }, { status: 400 });
    }
    setSetting(db, "templates", templates);
    logAction(user.id, user.name, user.role, "تحديث قوالب الرسائل", "settings", "templates", "تعديل قوالب واتساب وSMS");
    return NextResponse.json({ ok: true });
  }

  if (body?.type === "user_role") {
    const userId = String(body.value?.userId ?? "");
    const role = String(body.value?.role ?? "") as Role;
    const validRoles: Role[] = ["admin", "manager", "reception", "doctor"];
    if (!validRoles.includes(role)) {
      return NextResponse.json({ ok: false, error: "دور غير صالح" }, { status: 400 });
    }
    const target = one<{ id: string; name: string }>(db, "SELECT id, name FROM users WHERE id = ?", userId);
    if (!target) return NextResponse.json({ ok: false, error: "المستخدم غير موجود" }, { status: 404 });
    run(db, "UPDATE users SET role = ? WHERE id = ?", role, userId);
    logAction(user.id, user.name, user.role, "تغيير دور مستخدم", "user", userId, `${target.name} ← ${role}`);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: "نوع إعداد غير معروف" }, { status: 400 });
}
