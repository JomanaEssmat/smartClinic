import { expect, test } from "@playwright/test";
import { expectToast, loginAs } from "./helpers";

test("a reminder link lets the patient confirm without an account", async ({ page, browser }) => {
  await loginAs(page, "reception");
  await page.goto("/risk");

  // Some demo patients have not given contact consent; try rows until a reminder is prepared.
  const remindButtons = page.locator('button[title="إرسال تذكير"]');
  const ready = page.getByRole("dialog", { name: "التذكير جاهز للإرسال" });
  const count = await remindButtons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < Math.min(count, 8) && !(await ready.isVisible()); i++) {
    await remindButtons.nth(i).click();
    await ready.or(page.locator('[role="status"]')).first().waitFor();
  }
  await expect(ready).toBeVisible();

  const message = await ready.locator("p.whitespace-pre-wrap").innerText();
  const link = message.match(/https?:\/\/\S+\/c\/[A-Za-z0-9_-]+/)?.[0];
  expect(link).toBeTruthy();
  await expect(ready.getByRole("link", { name: /فتح (واتساب|الرسائل)/ })).toHaveAttribute("href", /^(https:\/\/wa\.me\/20|sms:\+20)/);

  // The patient opens the link in their own browser, signed out.
  const patient = await browser.newContext();
  const patientPage = await patient.newPage();
  await patientPage.goto(link!);
  await expect(patientPage.getByRole("heading", { name: /أهلاً/ })).toBeVisible();
  await patientPage.getByRole("button", { name: "تأكيد الحضور" }).click();
  await expect(patientPage.getByText("شكرًا لتأكيدك")).toBeVisible();
  await patient.close();
});

test("an unknown link shows a friendly message", async ({ page }) => {
  await page.goto("/c/this-link-does-not-exist-123456");
  await expect(page.getByText("الرابط غير صالح أو انتهت صلاحيته")).toBeVisible();
});

test("an admin creates a staff account that can sign in", async ({ page, browser }) => {
  await loginAs(page, "admin");
  await page.goto("/settings?tab=users");
  await page.getByRole("button", { name: "إضافة مستخدم" }).click();
  const dialog = page.getByRole("dialog", { name: "إضافة مستخدم" });
  await dialog.getByLabel("الاسم").fill("سارة فؤاد");
  await dialog.getByLabel("البريد الإلكتروني").fill("sara.e2e@clinic.test");
  await dialog.getByLabel("كلمة مرور مؤقتة").fill("temp-pass-123");
  await dialog.getByRole("button", { name: "حفظ" }).click();
  await expectToast(page, "تمت إضافة المستخدم");
  await expect(page.getByText("sara.e2e@clinic.test")).toBeVisible();

  const other = await browser.newContext();
  const p = await other.newPage();
  await p.goto("/login");
  await p.getByLabel("البريد الإلكتروني").fill("sara.e2e@clinic.test");
  await p.getByLabel("كلمة المرور").fill("temp-pass-123");
  await p.getByRole("button", { name: "دخول", exact: true }).click();
  await p.waitForURL("**/today");
  await expect(p.getByText("سارة فؤاد").first()).toBeVisible();
  await other.close();
});
