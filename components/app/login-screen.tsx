import { LoginForm, BrandPanel } from "@/app/login/login-form";

export function LoginScreen() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />
      <div className="flex items-center justify-center px-6 py-10">
        <LoginForm />
      </div>
    </div>
  );
}
