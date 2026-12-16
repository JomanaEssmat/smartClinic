import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test("a wrong password is refused with a message", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("البريد الإلكتروني").fill("reception@smartclinic.ai");
  await page.getByLabel("كلمة المرور").fill("wrong-password");
  await page.getByRole("button", { name: "دخول", exact: true }).click();
  await expect(page.getByText("بيانات الدخول غير صحيحة")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("signs in, keeps the session, and signs out", async ({ page }) => {
  await loginAs(page, "reception");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/today/);

  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await page.waitForURL("**/login");
  await page.goto("/today");
  await expect(page).toHaveURL(/\/login/);
});

test("pages are protected by role", async ({ page }) => {
  await loginAs(page, "doctor");
  await expect(page.getByRole("link", { name: "الإعدادات" })).toHaveCount(0);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/today/);

  const res = await page.request.post("/api/users", { data: {} });
  expect(res.status()).toBe(403);
});

test("API rejects requests from another site (CSRF)", async ({ page }) => {
  await loginAs(page, "admin");
  const res = await page.request.put("/api/settings", {
    headers: { Origin: "https://evil.example" },
    data: { type: "thresholds", value: { medium: 10, high: 20 } },
  });
  expect(res.status()).toBe(403);
});
