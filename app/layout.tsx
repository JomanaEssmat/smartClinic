import type { Metadata } from "next";
import "@fontsource-variable/cairo";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  title: "سمارت كلينيك — إدارة ذكية للعيادات",
  description:
    "نظام يستبق غياب المرضى: تنبؤ بخطر عدم الحضور، إجراءات مقترحة، ولوحة يومية سريعة للاستقبال.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-canvas text-ink">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
