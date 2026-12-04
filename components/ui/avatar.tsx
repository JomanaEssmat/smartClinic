import * as React from "react";
import { initials } from "@/lib/format";

const PALETTE = [
  "#0F766E",
  "#2563EB",
  "#7C3AED",
  "#D97706",
  "#DB2777",
  "#0891B2",
  "#4D7C0F",
  "#B45309",
];

export function Avatar({
  name,
  color,
  size = "md",
  className = "",
}: {
  name: string;
  color?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const sizes = {
    sm: "h-8 w-8 text-[11px]",
    md: "h-10 w-10 text-sm",
    lg: "h-12 w-12 text-base",
    xl: "h-16 w-16 text-xl",
  };
  const bg =
    color ??
    PALETTE[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${sizes[size]} ${className}`}
      style={{ backgroundColor: bg }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
