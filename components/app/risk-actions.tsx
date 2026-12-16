"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Phone, BellRing, ListPlus, Loader2, Copy, ExternalLink } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type RiskAction = "call" | "remind" | "waitlist" | "confirm";

const LABELS: Record<RiskAction, string> = {
  call: "مكالمة تأكيد",
  remind: "إرسال تذكير",
  waitlist: "إضافة للانتظار",
  confirm: "تأكيد الموعد",
};

const ICONS: Record<RiskAction, React.ReactNode> = {
  call: <Phone className="h-4 w-4" />,
  remind: <BellRing className="h-4 w-4" />,
  waitlist: <ListPlus className="h-4 w-4" />,
  confirm: <ListPlus className="h-4 w-4" />,
};

export function RiskActionButton({
  appointmentId,
  action,
  size = "md",
  withLabel = false,
  className = "",
}: {
  appointmentId: string;
  action: RiskAction;
  size?: "sm" | "md";
  withLabel?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<{ text: string; url: string } | null>(null);

  async function run() {
    setPending(true);
    try {
      const res = await fetch("/api/risk/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId, action }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast({ tone: "error", title: "تعذّر تنفيذ الإجراء", description: data.error });
        return;
      }
      if (action === "remind" && data.messageUrl) {
        // Shown in a dialog so the link opens from a real click (no popup blocker).
        setMessage({ text: data.message, url: data.messageUrl });
      } else {
        toast({ tone: "success", title: `تم: ${LABELS[action]}` });
      }
      router.refresh();
    } catch {
      toast({ tone: "error", title: "خطأ في الاتصال" });
    } finally {
      setPending(false);
    }
  }

  const isSms = message?.url.startsWith("sms:");

  return (
    <>
    <button
      onClick={run}
      disabled={pending}
      title={LABELS[action]}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-white font-medium text-ink-soft transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-50",
        size === "sm" ? "h-7 w-7 p-0" : "h-8 px-2.5 text-[11px]",
        withLabel && "w-auto px-2.5",
        className
      )}
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : ICONS[action]}
      {withLabel && LABELS[action]}
    </button>
    {message && (
      <Dialog
        open
        onClose={() => setMessage(null)}
        title="التذكير جاهز للإرسال"
        subtitle={`سيفتح ${isSms ? "تطبيق الرسائل" : "واتساب"} والرسالة مكتوبة؛ اضغط إرسال من رقم العيادة. الرابط يتيح للمريض التأكيد أو الإلغاء بنفسه.`}
        size="sm"
        footer={
          <>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(message.text);
                toast({ tone: "success", title: "تم نسخ الرسالة" });
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-medium text-ink hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
              نسخ
            </button>
            <a
              href={message.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setTimeout(() => setMessage(null), 300)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {isSms ? "فتح الرسائل" : "فتح واتساب"}
            </a>
          </>
        }
      >
        <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-ink" dir="rtl">
          {message.text}
        </p>
      </Dialog>
    )}
    </>
  );
}

export function RiskActionGroup({
  appointmentId,
  compact = false,
}: {
  appointmentId: string;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <RiskActionButton appointmentId={appointmentId} action="call" size={compact ? "sm" : "md"} />
      <RiskActionButton appointmentId={appointmentId} action="remind" size={compact ? "sm" : "md"} />
      <RiskActionButton appointmentId={appointmentId} action="waitlist" size={compact ? "sm" : "md"} />
    </div>
  );
}
