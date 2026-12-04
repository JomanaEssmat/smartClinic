import { ShieldCheck, AlertTriangle, Siren } from "lucide-react";
import { cn } from "@/lib/utils";
import { RISK_SHORT } from "@/lib/format";
import type { RiskBand } from "@/lib/types";

const TONES: Record<RiskBand, { pill: string; icon: React.ReactNode }> = {
  low: {
    pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: <ShieldCheck className="h-3.5 w-3.5" />,
  },
  medium: {
    pill: "bg-amber-50 text-amber-700 border-amber-200",
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
  },
  high: {
    pill: "bg-rose-50 text-rose-700 border-rose-200",
    icon: <Siren className="h-3.5 w-3.5" />,
  },
};

export function RiskBadge({
  band,
  score,
  size = "sm",
  className = "",
}: {
  band: RiskBand;
  score?: number;
  size?: "sm" | "md";
  className?: string;
}) {
  const tone = TONES[band];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border font-semibold",
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        tone.pill,
        className
      )}
    >
      {tone.icon}
      {RISK_SHORT[band]}
      {typeof score === "number" && (
        <span className="tabular opacity-70">· {score}%</span>
      )}
    </span>
  );
}
