"use client";

import * as React from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BookingDrawer } from "@/components/app/booking-drawer";
import type { Doctor } from "@/lib/types";

export function BookingLauncher({
  doctors,
  label = "موعد جديد",
  size = "md",
  variant = "primary",
  className = "",
  presetPatient = null,
}: {
  doctors: Doctor[];
  label?: string;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary";
  className?: string;
  presetPatient?: {
    id: string;
    name: string;
    phone: string;
    noShowRate: number;
    upcomingCount: number;
    riskBand: "low" | "medium" | "high";
    channelPref?: "whatsapp" | "sms" | "call" | "online" | "walkin";
  } | null;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} size={size} variant={variant} className={className}>
        <CalendarPlus className="h-4 w-4" />
        {label}
      </Button>
      <BookingDrawer
        open={open}
        onClose={() => setOpen(false)}
        doctors={doctors}
        presetPatient={presetPatient}
      />
    </>
  );
}
