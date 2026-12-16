import type { Metadata } from "next";
import { getPatientLinkView } from "@/lib/queries";
import { PatientLinkCard } from "./patient-link-card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تأكيد الموعد",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Public page a patient opens from their reminder to confirm or cancel. No login. */
export default async function PatientLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await getPatientLinkView(token);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4" dir="rtl">
      {view ? (
        <PatientLinkCard token={token} initial={view} />
      ) : (
        <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-6 text-center shadow-card">
          <h1 className="text-base font-bold text-ink">الرابط غير صالح أو انتهت صلاحيته</h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            روابط التأكيد تعمل حتى موعد الكشف فقط. للاستفسار أو تعديل الموعد تواصل مع العيادة مباشرة.
          </p>
        </div>
      )}
    </main>
  );
}
