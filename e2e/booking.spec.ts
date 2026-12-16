import { expect, test } from "@playwright/test";
import { expectToast, loginAs } from "./helpers";

test("reception books an appointment through the booking drawer", async ({ page }) => {
  await loginAs(page, "reception");
  await page.getByRole("button", { name: /موعد جديد/ }).first().click();
  const drawer = page.getByRole("dialog", { name: "موعد جديد" });

  await drawer.getByPlaceholder("ابحث بالاسم أو الموبايل…").fill("أحمد");
  await drawer.locator("button").filter({ hasText: "أحمد" }).first().click();
  await drawer.getByRole("button", { name: /التالي: اختيار الموعد/ }).click();

  // Find a day with a free slot for the default doctor.
  const slot = drawer.locator("button:not([disabled])").filter({ hasText: /^\s*\d{1,2}:\d{2}/ });
  const dateInput = drawer.locator('input[type="date"]');
  for (let i = 1; i <= 10 && (await slot.count()) === 0; i++) {
    const d = new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10);
    await dateInput.fill(d);
    await drawer.getByText("جارٍ تحميل الأوقات…").waitFor({ state: "detached" }).catch(() => {});
  }
  await slot.first().click();

  await drawer.getByRole("button", { name: /التالي: مراجعة/ }).click();
  await expect(drawer.getByText(/الخطورة/).first()).toBeVisible();
  await drawer.getByRole("button", { name: /تأكيد الحجز/ }).click();
  await expectToast(page, "تم حجز الموعد");
});

test("staff move an appointment through its statuses", async ({ page }) => {
  await loginAs(page, "reception");
  await page.goto("/appointments");
  // The status pill of a booked appointment opens a menu with only the allowed next statuses.
  await page.locator('button[aria-haspopup="menu"]').filter({ hasText: "محجوز" }).first().click();
  const menu = page.getByRole("menu", { name: "تغيير حالة الموعد" });
  const menuOption = (label: string) => menu.getByRole("menuitem", { name: label, exact: true });
  await expect(menuOption("مؤكد")).toBeVisible();
  await expect(menuOption("مكتمل")).toHaveCount(0);
  await menuOption("مؤكد").click();
  await expectToast(page, "تم تحديث الحالة إلى «مؤكد»");
});
