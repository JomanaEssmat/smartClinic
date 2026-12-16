"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

const TEMPLATE_META: { key: string; label: string; hint: string }[] = [
  { key: "whatsapp_reminder", label: "تذكير واتساب", hint: "يُرسل قبل الموعد بـ 24 ساعة" },
  { key: "sms_reminder", label: "تذكير SMS", hint: "بديل قصير لمن يفضل الرسائل النصية" },
  { key: "whatsapp_confirm", label: "رسالة تأكيد الموعد", hint: "بعد تأكيد المريض" },
  { key: "whatsapp_reschedule", label: "رسالة إعادة الجدولة", hint: "بعد تعديل الموعد" },
  { key: "high_risk_call", label: "ملاحظة مكالمة الخطورة المرتفعة", hint: "تظهر للاستقبال في مركز المخاطر" },
];

export function TemplatesForm({ initial }: { initial: Record<string, string> }) {
  const router = useRouter();
  const { toast } = useToast();
  const [templates, setTemplates] = React.useState<Record<string, string>>(initial);
  const [saving, setSaving] = React.useState(false);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "templates", value: templates }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast({ tone: "error", title: "تعذّر حفظ القوالب", description: data.error });
        return;
      }
      toast({ tone: "success", title: "تم حفظ قوالب الرسائل" });
      router.refresh();
    } catch {
      toast({ tone: "error", title: "خطأ في الاتصال" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
        <h2 className="text-sm font-semibold text-ink">قوالب الرسائل</h2>
        <p className="mt-0.5 text-[11px] text-ink-muted">
          المتغيرات المتاحة: {"{patient}"} {"{doctor}"} {"{date}"} {"{time}"} {"{branch}"} {"{link}"} (رابط التأكيد أو الإلغاء للمريض)
        </p>
        <div className="mt-4 space-y-3">
          {TEMPLATE_META.map((t) => (
            <div key={t.key}>
              <Textarea
                label={t.label}
                hint={t.hint}
                rows={2}
                value={templates[t.key] ?? ""}
                onChange={(e) => setTemplates((prev) => ({ ...prev, [t.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <Button onClick={save} loading={saving}>
            <Save className="h-4 w-4" />
            حفظ القوالب
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ThresholdsForm({
  initial,
}: {
  initial: { medium: number; high: number };
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [medium, setMedium] = React.useState(String(initial.medium));
  const [high, setHigh] = React.useState(String(initial.high));
  const [saving, setSaving] = React.useState(false);

  async function save() {
    const m = Number(medium);
    const h = Number(high);
    if (!Number.isFinite(m) || !Number.isFinite(h) || m < 5 || h <= m || h > 95) {
      toast({
        tone: "error",
        title: "قيم غير صالحة",
        description: "يجب أن تكون عتبة المتوسط أقل من المرتفع، وبين 5 و95.",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "thresholds", value: { medium: m, high: h } }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast({ tone: "error", title: "تعذّر حفظ العتبات", description: data.error });
        return;
      }
      toast({ tone: "success", title: "تم تحديث عتبات الخطورة", description: "تُطبق على تقييم المواعيد الجديدة." });
      router.refresh();
    } catch {
      toast({ tone: "error", title: "خطأ في الاتصال" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
      <h2 className="text-sm font-semibold text-ink">عتبات تصنيف الخطورة</h2>
      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
        تُستخدم لتحويل درجة الاحتمال إلى فئة (منخفض / متوسط / مرتفع) وتحديد الإجراء المقترح.
      </p>

      <div className="mt-4 space-y-2">
        <div className="flex h-3 overflow-hidden rounded-full">
          <div className="bg-emerald-400" style={{ width: `${Number(medium)}%` }} />
          <div className="bg-amber-400" style={{ width: `${Number(high) - Number(medium)}%` }} />
          <div className="bg-rose-400" style={{ width: `${100 - Number(high)}%` }} />
        </div>
        <div className="flex justify-between text-[10px] text-ink-muted">
          <span>منخفض: أقل من {medium}%</span>
          <span>متوسط: {medium}–{high}%</span>
          <span>مرتفع: {high}%+</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Input
          label="عتبة المتوسط (%)"
          dir="ltr"
          value={medium}
          onChange={(e) => setMedium(e.target.value)}
        />
        <Input
          label="عتبة المرتفع (%)"
          dir="ltr"
          value={high}
          onChange={(e) => setHigh(e.target.value)}
        />
      </div>

      <div className="mt-4 flex justify-end">
        <Button onClick={save} loading={saving}>
          <Save className="h-4 w-4" />
          حفظ العتبات
        </Button>
      </div>
    </div>
  );
}
