"use client";

import * as React from "react";
import { KeyRound } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { sendJson } from "@/lib/api-client";

/** Sidebar button: the signed-in user changes their own password. */
export function ChangePasswordButton() {
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [repeat, setRepeat] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  function openDialog() {
    setCurrent("");
    setNext("");
    setRepeat("");
    setError("");
    setOpen(true);
  }

  async function save() {
    if (next !== repeat) {
      setError("كلمتا المرور الجديدتان غير متطابقتين");
      return;
    }
    setSaving(true);
    setError("");
    const result = await sendJson("/api/auth/password", "POST", { currentPassword: current, newPassword: next });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast({ tone: "success", title: "تم تغيير كلمة المرور", description: "تم تسجيل الخروج من أي جهاز آخر" });
    setOpen(false);
  }

  return (
    <>
      <button
        onClick={openDialog}
        className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink"
        aria-label="تغيير كلمة المرور"
        title="تغيير كلمة المرور"
      >
        <KeyRound className="h-4 w-4" />
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="تغيير كلمة المرور"
        size="sm"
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
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Input
            label="كلمة المرور الحالية"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <Input
            label="كلمة المرور الجديدة"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            hint="8 أحرف على الأقل"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <Input
            label="تأكيد كلمة المرور الجديدة"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <button type="submit" className="hidden" />
        </form>
      </Dialog>
    </>
  );
}
