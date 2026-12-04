"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";
import { ROLE_LABEL } from "@/lib/format";
import type { Role } from "@/lib/types";

export function UserRoleSelect({
  userId,
  role,
  disabled,
}: {
  userId: string;
  role: Role;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [value, setValue] = React.useState(role);
  const [saving, setSaving] = React.useState(false);

  async function change(next: string) {
    setValue(next as Role);
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "user_role", value: { userId, role: next } }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setValue(role);
        toast({ tone: "error", title: "تعذّر تغيير الدور", description: data.error });
        return;
      }
      toast({ tone: "success", title: "تم تحديث الدور", description: ROLE_LABEL[next as Role] });
      router.refresh();
    } catch {
      setValue(role);
      toast({ tone: "error", title: "خطأ في الاتصال" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <select
      value={value}
      disabled={disabled || saving}
      onChange={(e) => change(e.target.value)}
      className="h-8 rounded-lg border border-line bg-white px-2 text-[11px] text-ink focus:border-brand-500 focus:outline-none disabled:opacity-50"
    >
      <option value="admin">{ROLE_LABEL.admin}</option>
      <option value="manager">{ROLE_LABEL.manager}</option>
      <option value="reception">{ROLE_LABEL.reception}</option>
      <option value="doctor">{ROLE_LABEL.doctor}</option>
    </select>
  );
}
