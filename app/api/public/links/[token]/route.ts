import { NextRequest, NextResponse } from "next/server";
import { applyPatientLinkAction } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { patientLinkActionSchema } from "@/lib/validation";

/**
 * POST { action: "confirm" | "cancel" } — public, no login: the patient proves
 * who they are by holding the unguessable link token sent in their reminder.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = await parseBody(req, patientLinkActionSchema);
  if (!parsed.ok) return parsed.response;

  const result = await applyPatientLinkAction(token, parsed.data.action);
  if (!result.ok) return jsonError(result.error, result.status);
  return NextResponse.json({ ok: true, view: result.view });
}
