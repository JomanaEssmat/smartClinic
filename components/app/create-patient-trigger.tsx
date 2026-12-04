"use client";

import * as React from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreatePatientDialog } from "@/components/app/create-patient-dialog";

export function CreatePatientTrigger({
  label = "مريض جديد",
  size = "md",
  variant = "primary",
}: {
  label?: string;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary" | "outline";
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} size={size} variant={variant}>
        <UserPlus className="h-4 w-4" />
        {label}
      </Button>
      <CreatePatientDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
