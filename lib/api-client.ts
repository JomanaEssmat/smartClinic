/** Small fetch wrapper for client components: JSON in, `{ ok, error }` out, never throws. */
export async function sendJson<T = Record<string, unknown>>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body: unknown
): Promise<({ ok: true } & T) | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return { ok: false, error: data?.error ?? "تعذّر تنفيذ الطلب" };
    return data;
  } catch {
    return { ok: false, error: "خطأ في الاتصال بالخادم" };
  }
}
