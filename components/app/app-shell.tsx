"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  CalendarDays,
  Users,
  Stethoscope,
  ShieldAlert,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Bell,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { RiskBadge } from "@/components/ui/risk-badge";
import { ChangePasswordButton } from "@/components/app/change-password";
import { ROLE_LABEL } from "@/lib/format";
import type { Role, User } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  roles: Role[];
  exact?: boolean;
}

const NAV: NavItem[] = [
  { href: "/today", label: "لوحة اليوم", icon: <Activity className="h-4.5 w-4.5" />, roles: ["admin", "manager", "reception", "doctor"] },
  { href: "/appointments", label: "التقويم", icon: <CalendarDays className="h-4.5 w-4.5" />, roles: ["admin", "manager", "reception", "doctor"] },
  { href: "/patients", label: "المرضى", icon: <Users className="h-4.5 w-4.5" />, roles: ["admin", "manager", "reception", "doctor"] },
  { href: "/doctors", label: "الأطباء والجداول", icon: <Stethoscope className="h-4.5 w-4.5" />, roles: ["admin", "manager", "reception", "doctor"] },
  { href: "/risk", label: "مركز المخاطر", icon: <ShieldAlert className="h-4.5 w-4.5" />, roles: ["admin", "manager", "reception"] },
  { href: "/dashboard", label: "التقارير والتحليلات", icon: <BarChart3 className="h-4.5 w-4.5" />, roles: ["admin", "manager"] },
  { href: "/settings", label: "الإعدادات", icon: <Settings className="h-4.5 w-4.5" />, roles: ["admin", "manager"] },
];

export interface AlertItem {
  id: string;
  patientName: string;
  time: string;
  doctorName: string;
  riskScore: number;
}

export function AppShell({
  user,
  children,
  dateLabel,
  alerts,
  alertCount,
}: {
  user: User;
  children: React.ReactNode;
  dateLabel: string;
  alerts: AlertItem[];
  alertCount?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [alertsOpen, setAlertsOpen] = React.useState(false);
  const alertsRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!alertsOpen) return;
    const handler = (e: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) setAlertsOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [alertsOpen]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const items = NAV.filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-64 flex-col border-l border-line bg-white transition-transform duration-200 lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        <div className="flex h-16 items-center gap-3 border-b border-line px-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm shadow-brand-900/20">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">سمارت كلينيك</p>
            <p className="truncate text-[11px] text-ink-muted">عيادة النيل · فرع المعادي</p>
          </div>
          <button
            className="ms-auto rounded-lg p-1.5 text-ink-muted hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="إغلاق القائمة"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="القائمة الرئيسية">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
            إدارة العيادة
          </p>
          {items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-brand-50 text-brand-800"
                    : "text-ink-soft hover:bg-slate-50 hover:text-ink"
                )}
              >
                <span className={cn("shrink-0", active ? "text-brand-700" : "text-ink-muted")}>
                  {item.icon}
                </span>
                {item.label}
                {item.href === "/risk" && (alertCount ?? alerts.length) > 0 && (
                  <span className="ms-auto rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 tabular">
                    {alertCount ?? alerts.length}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-xl bg-slate-50/80 p-2.5">
            <Avatar name={user.name} color={user.avatarColor} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-ink">{user.name}</p>
              <p className="truncate text-[10px] text-ink-muted">{ROLE_LABEL[user.role]}</p>
            </div>
            <ChangePasswordButton />
            <button
              onClick={logout}
              className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 px-1 text-[10px] leading-relaxed text-ink-muted">
            مصمم بما يتوافق مع مبادئ قانون حماية البيانات المصري 151/2020
          </p>
        </div>
      </aside>

      {/* Main */}
      <div className="lg:ps-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-white/85 px-4 backdrop-blur sm:px-6">
          <button
            className="rounded-lg p-2 text-ink-soft hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="فتح القائمة"
          >
            <Menu className="h-5 w-5" />
          </button>

          <GlobalSearch />

          <div className="ms-auto flex items-center gap-1.5 sm:gap-3">
            <span className="hidden rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-medium text-ink-soft md:inline-flex">
              {dateLabel}
            </span>

            {user.role !== "doctor" && (
            <div className="relative" ref={alertsRef}>
              <button
                onClick={() => setAlertsOpen((v) => !v)}
                className="relative rounded-xl border border-line bg-white p-2.5 text-ink-soft transition-colors hover:bg-slate-50"
                aria-label="تنبيهات المواعيد عالية الخطورة"
              >
                <Bell className="h-4.5 w-4.5" />
                {(alertCount ?? alerts.length) > 0 && (
                  <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                    {alertCount ?? alerts.length}
                  </span>
                )}
              </button>
              {alertsOpen && (
                <div className="absolute end-0 top-full z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-line bg-white shadow-float animate-dialog">
                  <div className="border-b border-line px-4 py-3">
                    <p className="text-sm font-semibold text-ink">مواعيد تحتاج متابعة</p>
                    <p className="text-[11px] text-ink-muted">أعلى درجات خطورة الغياب</p>
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    {alerts.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-ink-muted">لا توجد مواعيد عالية الخطورة حاليًا.</p>
                    ) : (
                      alerts.slice(0, 5).map((a) => (
                        <Link
                          key={a.id}
                          href="/risk"
                          onClick={() => setAlertsOpen(false)}
                          className="flex items-center gap-3 border-b border-line/60 px-4 py-2.5 transition-colors hover:bg-slate-50"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-ink">{a.patientName}</p>
                            <p className="truncate text-[10px] text-ink-muted">
                              {a.doctorName} · {a.time}
                            </p>
                          </div>
                          <RiskBadge band="high" score={a.riskScore} />
                        </Link>
                      ))
                    )}
                  </div>
                  <Link
                    href="/risk"
                    className="block border-t border-line bg-slate-50/70 px-4 py-2.5 text-center text-xs font-semibold text-brand-700 hover:bg-brand-50"
                  >
                    فتح مركز المخاطر
                  </Link>
                </div>
              )}
            </div>
            )}

            <div className="hidden items-center gap-2 sm:flex">
              <Avatar name={user.name} color={user.avatarColor} size="sm" />
              <div className="leading-tight">
                <p className="max-w-[120px] truncate text-xs font-semibold text-ink">{user.name}</p>
                <p className="text-[10px] text-ink-muted">{ROLE_LABEL[user.role]}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [results, setResults] = React.useState<
    { id: string; name: string; phone: string; noShowRate: number; riskBand: "low" | "medium" | "high" }[]
  >([]);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  React.useEffect(() => {
    if (q.trim().length < 1) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/patients?q=${encodeURIComponent(q.trim())}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (data.ok) setResults(data.patients);
      } catch {
        /* aborted */
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  return (
    <div className="relative w-full max-w-md" ref={ref}>
      <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-muted" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="ابحث بالاسم أو الموبايل أو رقم الملف…"
        className="h-10 w-full rounded-xl border border-line bg-white ps-9 pe-3 text-sm text-ink placeholder:text-ink-muted/70 transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        aria-label="البحث عن مريض"
      />
      {open && q.trim().length > 0 && (
        <div className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-float animate-dialog">
          {results.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-ink-muted">لا توجد نتائج مطابقة.</div>
          ) : (
            <ul className="max-h-72 overflow-y-auto" role="listbox">
              {results.map((p) => (
                <li key={p.id} role="option">
                  <button
                    onClick={() => {
                      setOpen(false);
                      setQ("");
                      router.push(`/patients/${p.id}`);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-right transition-colors hover:bg-slate-50"
                  >
                    <Avatar name={p.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{p.name}</p>
                      <p className="truncate text-[10px] tabular text-ink-muted">
                        {p.phone.slice(0, 3)}****{p.phone.slice(-4)}
                      </p>
                    </div>
                    <RiskBadge band={p.riskBand} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={`/patients?q=${encodeURIComponent(q.trim())}`}
            onClick={() => setOpen(false)}
            className="block border-t border-line bg-slate-50/70 px-4 py-2 text-center text-[11px] font-semibold text-brand-700 hover:bg-brand-50"
          >
            عرض كل النتائج في سجل المرضى
          </Link>
        </div>
      )}
    </div>
  );
}
