"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { UserPlus, Loader2 } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import type { Channel } from "@/lib/types";

export function CreatePatientDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (patient: { id: string; name: string }) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [birthYear, setBirthYear] = React.useState("");
  const [gender, setGender] = React.useState<"" | "male" | "female">("");
  const [consentContact, setConsentContact] = React.useState(false);
  const [consentAnalysis, setConsentAnalysis] = React.useState(false);
  const [channel, setChannel] = React.useState<Channel>("whatsapp");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setName("");
    setPhone("");
    setBirthYear("");
    setGender("");
    setConsentContact(false);
    setConsentAnalysis(false);
    setChannel("whatsapp");
    setNotes("");
    setError("");
  }, [open]);

  async function save() {
    if (!name.trim() || !phone.trim()) {
      setError("الاسم ورقم الموبايل مطلوبان");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          birthYear: birthYear.trim() || null,
          gender: gender || null,
          channelPref: channel,
          consentContact,
          consentAnalysis,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "تعذّر حفظ المريض");
        return;
      }
      toast({ tone: "success", title: "تم تسجيل المريض", description: data.patient.name });
      onCreated?.(data.patient);
      onClose();
      router.refresh();
    } catch {
      setError("خطأ في الاتصال");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="تسجيل مريض جديد"
      subtitle="حقول أساسية فقط — يمكنك استكمال الملف لاحقًا"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button onClick={save} loading={saving}>
            <UserPlus className="h-4 w-4" />
            حفظ المريض
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="الاسم بالكامل"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثال: أحمد محمود سليم"
            className="col-span-2"
          />
          <Input
            label="رقم الموبايل"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01xxxxxxxxx"
          />
          <Input
            label="سنة الميلاد (اختياري)"
            dir="ltr"
            inputMode="numeric"
            value={birthYear}
            onChange={(e) => setBirthYear(e.target.value)}
            placeholder="1990"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="النوع"
            value={gender}
            onChange={(e) => setGender(e.target.value as "" | "male" | "female")}
          >
            <option value="">غير محدد</option>
            <option value="male">ذكر</option>
            <option value="female">أنثى</option>
          </Select>
          <Select
            label="قناة التواصل المفضلة"
            value={channel}
            onChange={(e) => setChannel(e.target.value as Channel)}
          >
            <option value="whatsapp">واتساب</option>
            <option value="sms">رسالة نصية</option>
            <option value="call">مكالمة</option>
          </Select>
        </div>
        <Textarea
          label="ملاحظات"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="أي معلومات تساعد الطبيب أو الاستقبال…"
          rows={2}
        />
        {error && (
          <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}
        <div className="space-y-2 rounded-xl border border-line bg-slate-50/60 p-3">
          <ConsentRow
            label="وافق المريض على التواصل"
            hint="تذكيرات واتساب / SMS / مكالمات"
            checked={consentContact}
            onChange={setConsentContact}
          />
          <ConsentRow
            label="وافق المريض على تحليل بيانات الحضور"
            hint="لتحسين توقع عدم الحضور"
            checked={consentAnalysis}
            onChange={setConsentAnalysis}
          />
        </div>
        <p className="text-[10px] leading-relaxed text-ink-muted">
          لا تُسجَّل أي موافقة إلا إذا وافق المريض صراحةً، ويمكن تعديلها لاحقًا من ملف المريض.
        </p>
        {saving && <Loader2 className="hidden" />}
      </div>
    </Dialog>
  );
}

function ConsentRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold text-ink">{label}</p>
        <p className="text-[10px] text-ink-muted">{hint}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}
