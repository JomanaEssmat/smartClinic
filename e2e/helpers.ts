import { expect, type Page } from "@playwright/test";

export const ROLE_BUTTON = {
  reception: "الاستقبال",
  manager: "مدير العيادة",
  doctor: "طبيب",
  admin: "مدير النظام",
} as const;

/** Signs in with a one-click demo account. */
export async function loginAs(page: Page, role: keyof typeof ROLE_BUTTON) {
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(ROLE_BUTTON[role]) }).first().click();
  await page.waitForURL("**/today");
}

export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator('[role="status"]').filter({ hasText: text }).first()).toBeVisible();
}
