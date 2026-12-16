"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { sendJson } from "@/lib/api-client";
import type { Channel, Patient } from "@/lib/types";

/** Edit a patient's profile. Consent is changed separately, from the consent switches. */
export function EditPatientButton({ patient }: { patient: Patient }) {
  const router = useRouter();
  const { toast } = useToast();
  const initial = React.useCallback(
    () => ({
      name: patient.name,
      phone: patient.phone,
      nationalId: patient.nationalId,
      birthYear: patient.birthYear ? String(patient.birthYear) : "",
      gender: (patient.gender ?? "") as "" | "male" | "female",
      channelPref: patient.channelPref,
      notes: patient.notes,
    }),
    [patient]
  );
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  const set = <K extends keyof ReturnType<typeof initial>>(key: K, value: ReturnType<typeof initial>[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function save() {
    setSaving(true);
    setError("");
    const result = await sendJson(`/api/patients/${patient.id}`, "PATCH", {
      ...form,
      birthYear: form.birthYear.trim() || null,
      gender: form.gender || null,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast({ tone: "success", title: "تم حفظ بيانات المريض", description: "تم تسجيل التعديل في سجل التدقيق." });
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setForm(initial());
          setError("");
          setOpen(true);
        }}
      >
        <Pencil className="h-4 w-4" />
        تعديل البيانات
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="تعديل بيانات المريض"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={save} loading={saving}>
              حفظ
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Input label="الاسم بالكامل" value={form.name} onChange={(e) => set("name", e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="رقم الموبايل" dir="ltr" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
            <Input
              label="الرقم القومي (اختياري)"
              dir="ltr"
              inputMode="numeric"
              value={form.nationalId}
              onChange={(e) => set("nationalId", e.target.value)}
            />
            <Input
              label="سنة الميلاد (اختياري)"
              dir="ltr"
              inputMode="numeric"
              value={form.birthYear}
              onChange={(e) => set("birthYear", e.target.value)}
            />
            <Select label="النوع" value={form.gender} onChange={(e) => set("gender", e.target.value as "" | "male" | "female")}>
              <option value="">غير محدد</option>
              <option value="male">ذكر</option>
              <option value="female">أنثى</option>
            </Select>
          </div>
          <Select
            label="قناة التواصل المفضلة"
            hint="تحدد هل يُرسل التذكير عبر واتساب أو SMS"
            value={form.channelPref}
            onChange={(e) => set("channelPref", e.target.value as Channel)}
          >
            <option value="whatsapp">واتساب</option>
            <option value="sms">رسالة نصية</option>
            <option value="call">مكالمة</option>
          </Select>
          <Textarea label="ملاحظات" rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}
