"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Activity, Stethoscope, ShieldCheck, Sparkles, Loader2, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

const DEMO_ROLES = [
  { label: "الاستقبال", email: "reception@smartclinic.ai", hint: "لوحة اليوم والحجز" },
  { label: "مدير العيادة", email: "manager@smartclinic.ai", hint: "التحليلات والتقارير" },
  { label: "طبيب", email: "doctor@smartclinic.ai", hint: "جدول اليوم والمرضى" },
  { label: "مدير النظام", email: "admin@smartclinic.ai", hint: "الأدوار والإعدادات" },
];

export function LoginForm({ demo }: { demo: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  async function submit(mail: string, pass: string) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: mail, password: pass }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "تعذّر تسجيل الدخول");
        setLoading(false);
        return;
      }
      toast({ tone: "success", title: `أهلًا ${data.user.name}`, description: "تم تسجيل الدخول بنجاح" });
      router.push("/today");
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم");
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-8">
        {demo && (
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-[11px] font-semibold text-brand-700">
            <Sparkles className="h-3.5 w-3.5" />
            نسخة تجريبية — بيانات اصطناعية
          </div>
        )}
        <h1 className="text-2xl font-bold text-ink">تسجيل الدخول</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          ادخل بحسب دورك، وسيُحوّلك النظام تلقائيًا إلى الشاشة المناسبة.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(email, password);
        }}
        className="space-y-4"
      >
        <Input
          label="البريد الإلكتروني"
          type="email"
          dir="ltr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@smartclinic.ai"
          icon={<Mail className="h-4 w-4" />}
          required
        />
        <Input
          label="كلمة المرور"
          type="password"
          dir="ltr"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          icon={<Lock className="h-4 w-4" />}
          required
        />
        {error && (
          <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          دخول
        </Button>
      </form>

      {demo && (
        <>
      <div className="my-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-line" />
        <span className="text-[11px] text-ink-muted">أو دخول سريع بحسب الدور</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {DEMO_ROLES.map((role) => (
          <button
            key={role.email}
            onClick={() => submit(role.email, "demo1234")}
            disabled={loading}
            className="group rounded-xl border border-line bg-white px-3 py-3 text-right transition-all hover:border-brand-200 hover:bg-brand-50/50 hover:shadow-sm disabled:opacity-50"
          >
            <p className="text-sm font-semibold text-ink group-hover:text-brand-800">{role.label}</p>
            <p className="mt-0.5 text-[10px] text-ink-muted">{role.hint}</p>
          </button>
        ))}
      </div>

      <p className="mt-6 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-ink-muted">
        كلمة المرور التجريبية لجميع الأدوار: <span dir="ltr" className="font-mono font-semibold text-ink-soft">demo1234</span>
      </p>
        </>
      )}
    </div>
  );
}

export function BrandPanel() {
  return (
    <div className="relative hidden overflow-hidden bg-brand-950 lg:flex lg:flex-col lg:justify-between">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(20,184,166,0.28),transparent_45%),radial-gradient(circle_at_85%_80%,rgba(13,148,136,0.22),transparent_40%)]" />
      <div className="absolute -end-24 -top-24 h-72 w-72 rounded-full border border-white/5" />
      <div className="absolute -end-10 top-24 h-96 w-96 rounded-full border border-white/5" />

      <div className="relative z-10 flex items-center gap-3 p-10">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-brand-200 ring-1 ring-white/15 backdrop-blur">
          <Activity className="h-6 w-6" />
        </div>
        <div>
          <p className="text-lg font-bold text-white">سمارت كلينيك</p>
          <p className="text-[11px] text-brand-200/70">الذكاء لإدارة العيادات</p>
        </div>
      </div>

      <div className="relative z-10 max-w-xl px-10 pb-10">
        <h2 className="text-4xl font-bold leading-[1.25] text-white">
          حوّل الغياب المتوقع
          <br />
          إلى حضور مؤكّد.
        </h2>
        <p className="mt-4 text-sm leading-relaxed text-brand-100/80">
          يتنبأ النظام بمواعيد عدم الحضور قبل حدوثها، ويقترح الإجراء المناسب لكل موعد — قبل أن
          يضيع وقت الطبيب وإيراد العيادة.
        </p>

        <ul className="mt-8 space-y-3.5">
          {[
            { icon: <Stethoscope className="h-4 w-4" />, text: "تنبؤ بخطر الغياب لكل موعد مع تفسير الأسباب" },
            { icon: <ShieldCheck className="h-4 w-4" />, text: "إجراء مقترح: تذكير، تأكيد، أو احتياطي من الانتظار" },
            { icon: <Activity className="h-4 w-4" />, text: "لوحة يومية للاستقبال وتقارير للمدير في لحظة" },
          ].map((f) => (
            <li key={f.text} className="flex items-center gap-3 text-sm text-brand-50/90">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-brand-200 ring-1 ring-white/10">
                {f.icon}
              </span>
              {f.text}
            </li>
          ))}
        </ul>

        <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/20 text-[11px] font-bold text-rose-200">
                أم
              </span>
              <div>
                <p className="text-xs font-semibold text-white">أميرة فؤاد السباعي</p>
                <p className="text-[10px] text-brand-100/60">د. عمر حسن · 5:30 م</p>
              </div>
            </div>
            <span className="rounded-full border border-rose-300/30 bg-rose-400/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
              خطورة مرتفعة · 53%
            </span>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-brand-100/70">
            حجز قبل الموعد بـ 24 يومًا + غابت مرتين سابقًا · المقترح: مكالمة تأكيد
          </p>
        </div>
      </div>

      <div className="relative z-10 border-t border-white/10 px-10 py-4">
        <p className="text-[10px] text-brand-100/50">
          مصمم بما يتوافق مع مبادئ قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020
        </p>
      </div>
    </div>
  );
}
