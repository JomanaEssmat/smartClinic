import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, can } from "@/lib/auth";
import { scoreNoShow } from "@/lib/ml";
import { getThresholds } from "@/lib/queries";
import { jsonError, parseBody } from "@/lib/http";
import { scoreInputSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "book")) return jsonError("غير مصرح", 403);

  const parsed = await parseBody(req, scoreInputSchema);
  if (!parsed.ok) return parsed.response;

  const result = scoreNoShow(parsed.data, await getThresholds());
  return NextResponse.json({ ok: true, result });
}
