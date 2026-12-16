// Regenerates the README screenshots in docs/screenshots.
//   npm run build && APP_URL=https://smart-clinic-flame.vercel.app node scripts/e2e-server.mjs 3300   (another terminal)
//   node scripts/screenshots.mjs http://localhost:3300
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3300";
const out = "docs/screenshots";
const ROLE = { reception: "الاستقبال", manager: "مدير العيادة", admin: "مدير النظام" };

const browser = await chromium.launch();
const desktop = { viewport: { width: 1440, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" };

async function signedIn(role) {
  const context = await browser.newContext(desktop);
  const page = await context.newPage();
  await page.goto(`${base}/login`);
  await page.getByRole("button", { name: new RegExp(ROLE[role]) }).first().click();
  await page.waitForURL("**/today");
  return { context, page };
}

async function shot(page, path, name) {
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800); // charts animate in
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log("✓", name);
}

{
  const context = await browser.newContext(desktop);
  const page = await context.newPage();
  await shot(page, "/login", "login");
  await context.close();
}

const manager = await signedIn("manager");
await shot(manager.page, "/risk", "risk-center");
await shot(manager.page, "/dashboard", "dashboard");
await manager.context.close();

const admin = await signedIn("admin");
await shot(admin.page, "/settings?tab=thresholds", "model-settings");
await admin.context.close();

// Reception: daily board, then a reminder with its patient link.
const reception = await signedIn("reception");
await shot(reception.page, "/today", "today-board");
await reception.page.goto(`${base}/risk`, { waitUntil: "networkidle" });
const ready = reception.page.getByRole("dialog", { name: "التذكير جاهز للإرسال" });
const buttons = reception.page.locator('button[title="إرسال تذكير"]');
for (let i = 0; i < 8 && !(await ready.isVisible()); i++) {
  await buttons.nth(i).click();
  await ready.or(reception.page.locator('[role="status"]')).first().waitFor();
}
await reception.page.waitForTimeout(400);
await reception.page.screenshot({ path: `${out}/reminder.png` });
console.log("✓ reminder");
const link = (await ready.locator("p.whitespace-pre-wrap").innerText()).match(/https?:\/\/\S+\/c\/[\w-]+/)[0];
await reception.context.close();

const phone = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, locale: "ar-EG", isMobile: true });
const patient = await phone.newPage();
// The message shows APP_URL; open the same token on the local server.
await patient.goto(`${base}${new URL(link).pathname}`, { waitUntil: "networkidle" });
await patient.screenshot({ path: `${out}/patient-link.png` });
console.log("✓ patient-link");

await browser.close();
