"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Power, UserPlus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { sendJson } from "@/lib/api-client";
import { ROLE_LABEL } from "@/lib/format";
import type { Role } from "@/lib/types";

type Option = { id: string; name: string };

/** Admin: create a staff account. */
export function AddUserButton({ doctors, branches }: { doctors: Option[]; branches: Option[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    email: "",
    role: "reception" as Role,
    doctorId: "",
    branchId: branches[0]?.id ?? "",
    password: "",
  });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  function openDialog() {
    setForm({ name: "", email: "", role: "reception", doctorId: "", branchId: branches[0]?.id ?? "", password: "" });
    setError("");
    setOpen(true);
  }

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function save() {
    setSaving(true);
    setError("");
    const result = await sendJson<{ user: { name: string } }>("/api/users", "POST", {
      ...form,
      doctorId: form.role === "doctor" ? form.doctorId || null : null,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast({ tone: "success", title: "تمت إضافة المستخدم", description: result.user.name });
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button size="sm" onClick={openDialog}>
        <UserPlus className="h-3.5 w-3.5" />
        إضافة مستخدم
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="إضافة مستخدم"
        subtitle="يدخل المستخدم بالبريد وكلمة المرور المؤقتة، ويمكنه تغييرها بعد الدخول."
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
        <div className="space-y-3">
          <Input label="الاسم" value={form.name} onChange={(e) => set("name", e.target.value)} />
          <Input
            label="البريد الإلكتروني"
            type="email"
            dir="ltr"
            value={form.email}
            onChange={(e) => set("email", e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="الدور" value={form.role} onChange={(e) => set("role", e.target.value as Role)}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
            <Select label="الفرع" value={form.branchId} onChange={(e) => set("branchId", e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
          {form.role === "doctor" && (
            <Select
              label="ملف الطبيب المرتبط"
              hint="حساب الطبيب يرى جدوله ومرضاه فقط"
              value={form.doctorId}
              onChange={(e) => set("doctorId", e.target.value)}
            >
              <option value="">اختر الطبيب…</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          )}
          <Input
            label="كلمة مرور مؤقتة"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            hint="8 أحرف على الأقل"
            value={form.password}
            onChange={(e) => set("password", e.target.value)}
          />
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}

/** Admin: reset a user's password, or deactivate / reactivate the account. */
export function UserActions({
  userId,
  name,
  active,
  disabled,
}: {
  userId: string;
  name: string;
  active: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [resetOpen, setResetOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  async function resetPassword() {
    setSaving(true);
    setError("");
    const result = await sendJson(`/api/users/${userId}`, "PATCH", { action: "reset_password", password });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast({ tone: "success", title: "تم تعيين كلمة مرور جديدة", description: `تم تسجيل خروج ${name} من كل الأجهزة` });
    setResetOpen(false);
  }

  async function toggleActive() {
    setSaving(true);
    const result = await sendJson(`/api/users/${userId}`, "PATCH", { action: "set_active", active: !active });
    setSaving(false);
    setConfirmOpen(false);
    if (!result.ok) {
      toast({ tone: "error", title: "تعذّر تحديث الحساب", description: result.error });
      return;
    }
    toast({ tone: "success", title: active ? "تم إيقاف الحساب" : "تم تفعيل الحساب", description: name });
    router.refresh();
  }

  return (
    <div className="flex items-center gap-1.5">
      <Button
        size="sm"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          setPassword("");
          setError("");
          setResetOpen(true);
        }}
        title="إعادة تعيين كلمة المرور"
      >
        <KeyRound className="h-3.5 w-3.5" />
      </Button>
      <Button
        size="sm"
        variant={active ? "danger-soft" : "secondary"}
        disabled={disabled}
        onClick={() => setConfirmOpen(true)}
        title={active ? "إيقاف الحساب" : "تفعيل الحساب"}
      >
        <Power className="h-3.5 w-3.5" />
        {active ? "إيقاف" : "تفعيل"}
      </Button>

      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title={`كلمة مرور جديدة لـ ${name}`}
        subtitle="سيتم تسجيل خروجه من كل الأجهزة. أبلغه بكلمة المرور الجديدة بشكل آمن."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setResetOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={resetPassword} loading={saving}>
              تعيين
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="كلمة المرور الجديدة"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            hint="8 أحرف على الأقل"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        </div>
      </Dialog>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={active ? `إيقاف حساب ${name}؟` : `تفعيل حساب ${name}؟`}
        subtitle={
          active
            ? "لن يستطيع الدخول وسيتم تسجيل خروجه فورًا. يبقى سجله وبياناته كما هي."
            : "سيستطيع الدخول مرة أخرى بكلمة مروره الحالية."
        }
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              إلغاء
            </Button>
            <Button variant={active ? "danger" : "primary"} onClick={toggleActive} loading={saving}>
              {active ? "إيقاف الحساب" : "تفعيل الحساب"}
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink-muted">يُسجَّل هذا الإجراء في سجل التدقيق.</p>
      </Dialog>
    </div>
  );
}
