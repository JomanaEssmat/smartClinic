"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DoctorUtil, HeatCell, TrendPoint } from "@/lib/types";

export function TrendChart({ data }: { data: TrendPoint[] }) {
  const rows = data.map((d) => ({
    ...d,
    pct: Math.round(d.rate * 100),
  }));
  return (
    <div className="h-64 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f766e" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#0f766e" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef2f4" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "#7b9299" }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#7b9299" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `${v}%`}
            domain={[0, "auto"]}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as TrendPoint & { pct: number };
              return (
                <div className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] shadow-sm">
                  <p className="font-semibold text-ink">{d.label}</p>
                  <p className="text-ink-muted">
                    غياب {d.pct}% · {d.count} مواعيد مكتملة
                  </p>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="pct"
            stroke="#0f766e"
            strokeWidth={2}
            fill="url(#trendFill)"
            dot={{ r: 2.5, fill: "#0f766e", strokeWidth: 0 }}
            activeDot={{ r: 4, fill: "#0f766e" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function UtilizationChart({ data }: { data: DoctorUtil[] }) {
  const rows = data.map((d) => ({
    ...d,
    pct: Math.round(d.rate * 100),
  }));
  return (
    <div className="h-64 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef2f4" horizontal={false} />
          <XAxis type="number" domain={[0, 100]} hide />
          <YAxis
            type="category"
            dataKey="name"
            width={118}
            tick={{ fontSize: 10, fill: "#46636a" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(15,118,110,0.06)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as DoctorUtil & { pct: number };
              return (
                <div className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] shadow-sm">
                  <p className="font-semibold text-ink">{d.name}</p>
                  <p className="text-ink-muted">
                    {d.booked}/{d.capacity} موعدًا · {d.pct}%
                  </p>
                </div>
              );
            }}
          />
          <Bar dataKey="pct" radius={[0, 6, 6, 0]} barSize={14}>
            {rows.map((d) => (
              <Cell key={d.doctorId} fill={d.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const DAY_LABELS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export function Heatmap({ data }: { data: HeatCell[] }) {
  const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  const days = [0, 1, 2, 3, 4, 5, 6];
  const map = new Map(data.map((c) => [`${c.day}-${c.hour}`, c]));

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="grid grid-cols-[64px_repeat(12,1fr)] gap-1 text-center text-[9px] text-ink-muted">
          <span />
          {hours.map((h) => (
            <span key={h} className="tabular">
              {h}
            </span>
          ))}
        </div>
        {days.map((day) => (
          <div key={day} className="mt-1 grid grid-cols-[64px_repeat(12,1fr)] gap-1">
            <span className="flex items-center text-[10px] font-medium text-ink-soft">
              {DAY_LABELS[day]}
            </span>
            {hours.map((hour) => {
              const cell = map.get(`${day}-${hour}`);
              const rate = cell?.rate ?? 0;
              const meaningful = !!cell && cell.count >= 2;
              const bg = meaningful
                ? rate >= 0.3
                  ? "rgba(220,38,38,0.75)"
                  : rate >= 0.18
                    ? "rgba(217,119,6,0.65)"
                    : "rgba(15,118,110,0.45)"
                : "rgba(226,235,232,0.55)";
              return (
                <div
                  key={hour}
                  title={
                    cell
                      ? `${DAY_LABELS[day]} ${hour}:00 — غياب ${Math.round(rate * 100)}% من ${cell.count} مواعيد`
                      : `${DAY_LABELS[day]} ${hour}:00 — لا توجد بيانات كافية`
                  }
                  className="flex h-7 items-center justify-center rounded-md text-[9px] font-semibold tabular"
                  style={{ backgroundColor: bg, color: meaningful ? "#fff" : "#9fb2ad" }}
                >
                  {meaningful ? Math.round(rate * 100) : "·"}
                </div>
              );
            })}
          </div>
        ))}
        <div className="mt-3 flex items-center justify-end gap-3 text-[9px] text-ink-muted">
          <span>أقل</span>
          <span className="flex gap-0.5">
            <span className="h-2.5 w-5 rounded-sm bg-teal-700/45" />
            <span className="h-2.5 w-5 rounded-sm bg-amber-600/65" />
            <span className="h-2.5 w-5 rounded-sm bg-rose-600/75" />
          </span>
          <span>أعلى نسبة غياب</span>
        </div>
      </div>
    </div>
  );
}
