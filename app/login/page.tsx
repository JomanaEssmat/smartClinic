import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoginScreen } from "@/components/app/login-screen";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/today");

  // One-click demo accounts: only on the public demo and in local development.
  const demo = process.env.DEMO_MODE === "true" || process.env.NODE_ENV !== "production";
  return <LoginScreen demo={demo} />;
}
