import { NextResponse, type NextRequest } from "next/server";

/**
 * CSRF protection for the API: a state-changing request sent by a browser must
 * come from this site. Browsers always attach an Origin header to cross-site
 * POST/PUT/PATCH/DELETE requests, so a mismatch means another site is trying to
 * act with the user's cookie. Requests without Origin (curl, server-to-server)
 * carry no browser cookie by accident and are left to normal authentication.
 */
export function proxy(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return NextResponse.next();

  const origin = req.headers.get("origin");
  if (!origin) return NextResponse.next();

  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    originHost = null;
  }
  if (!host || originHost !== host) {
    return NextResponse.json({ ok: false, error: "طلب مرفوض: مصدر غير موثوق" }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
