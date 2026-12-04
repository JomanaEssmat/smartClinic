"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";

const COLORS: Record<string, string> = {
  completed: "#10b981",
  no_show: "#f43f5e",
  cancelled: "#cbd5e1",
  arrived: "#0ea5e9",
  in_consultation: "#6366f1",
};

const LABELS: Record<string, string> = {
  completed: "حضر",
  no_show: "لم يحضر",
  cancelled: "ملغي",
  arrived: "وصل",
  in_consultation: "قيد الكشف",
};

export interface ChartVisit {
  label: string;
  status: string;
}

export function AttendanceChart({ visits }: { visits: ChartVisit[] }) {
  const data = visits.map((v) => ({
    name: v.label,
    status: v.status,
    fill: COLORS[v.status] ?? "#94a3b8",
  }));

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-line bg-slate-50/60 text-xs text-ink-muted">
        لا توجد زيارات مسجلة بعد.
      </div>
    );
  }

  return (
    <div className="h-56 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef2f4" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: "#7b9299" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(15,118,110,0.06)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as { name: string; status: string };
              return (
                <div className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] shadow-sm">
                  <p className="font-semibold text-ink">{d.name}</p>
                  <p className="text-ink-muted">{LABELS[d.status] ?? d.status}</p>
                </div>
              );
            }}
          />
          <Bar dataKey="status" radius={[6, 6, 0, 0]} barSize={22}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
