import { NextResponse } from "next/server";
import type { z } from "zod";

export type Parsed<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

export function jsonError(error: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, error }, { status });
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "بيانات غير صالحة";
}

/** Reads a JSON body and validates it. On failure, returns a ready 400 response. */
export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<Parsed<z.output<S>>> {
  const body = await req.json().catch(() => undefined);
  if (body === undefined) return { ok: false, response: jsonError("طلب غير صالح", 400) };
  const result = schema.safeParse(body);
  if (!result.success) return { ok: false, response: jsonError(firstIssue(result.error), 400) };
  return { ok: true, data: result.data };
}

/** Validates URL search params. On failure, returns a ready 400 response. */
export function parseQuery<S extends z.ZodType>(params: URLSearchParams, schema: S): Parsed<z.output<S>> {
  const raw: Record<string, string> = {};
  params.forEach((value, key) => {
    if (value !== "") raw[key] = value;
  });
  const result = schema.safeParse(raw);
  if (!result.success) return { ok: false, response: jsonError(firstIssue(result.error), 400) };
  return { ok: true, data: result.data };
}
