import { chromium } from "playwright";
import { DatabaseSync } from "node:sqlite";

const base = "http://localhost:3000";
const db = new DatabaseSync("./db/custom.db");
const browser = await chromium.launch();
const results = [];
const check = (name, ok, extra = "") => {
  results.push({ name, ok, extra });
  console.log(`${ok ? "PASS" : "FAIL"} — ${name}${extra ? ` (${extra})` : ""}`);
};

// --- Reception flow ---
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "ar-EG" });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

await page.goto(`${base}/`, { waitUntil: "networkidle" });
check("root serves login", (await page.locator("text=تسجيل الدخول").count()) > 0);
await page.getByText("الاستقبال").first().click();
await page.waitForURL("**/today");
check("reception login", true);

const before = db.prepare("SELECT COUNT(*) c FROM appointments").get().c;
await page.getByRole("button", { name: /موعد جديد/ }).first().click();
await page.getByPlaceholder("ابحث بالاسم أو الموبايل…").fill("مريم");
await page.waitForTimeout(700);
await page.locator('[role="dialog"] button').filter({ hasText: "مريم" }).first().click();
await page.getByRole("button", { name: /التالي: اختيار الموعد/ }).click();
await page.waitForTimeout(900);
const slots = page.locator('[role="dialog"] button:not([disabled])').filter({ hasText: /:/ });
const slotCount = await slots.count();
if (slotCount > 0) {
  await slots.first().click();
  await page.getByRole("button", { name: /التالي: مراجعة/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /تأكيد الحجز/ }).click();
  await page.waitForTimeout(1200);
}
const after = db.prepare("SELECT COUNT(*) c FROM appointments").get().c;
check("booking creates appointment", after === before + 1, `slots=${slotCount}`);

// status change
await page.goto(`${base}/today`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
const card = page.locator('div[role="button"][tabindex="0"]').filter({ hasText: "محجوز" }).first();
await card.locator("button").first().click();
await page.waitForTimeout(300);
await page.locator("div.bottom-full").getByRole("button", { name: /مكتمل/ }).first().click();
await page.waitForTimeout(1000);
const statusToast = await page.locator('[role="status"]').allInnerTexts();
check("status change", statusToast.some((t) => t.includes("تم تحديث الحالة")));

// risk action
await page.goto(`${base}/risk`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
await page.locator('table button[title="مكالمة تأكيد"]').first().click();
await page.waitForTimeout(1000);
const riskToast = await page.locator('[role="status"]').allInnerTexts();
check("risk call action", riskToast.some((t) => t.includes("مكالمة تأكيد")));

// reschedule
await page.goto(`${base}/today`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
const futureCard = page.locator('div[role="button"][tabindex="0"]').filter({ hasText: "محجوز" }).first();
await futureCard.click();
await page.getByRole("button", { name: /إعادة جدولة/ }).first().click();
await page.waitForTimeout(900);
const rSlots = page.locator('[role="dialog"] button:not([disabled])').filter({ hasText: /:/ });
if ((await rSlots.count()) > 0) {
  await rSlots.first().click();
  await page.getByRole("button", { name: /تأكيد الموعد الجديد/ }).click();
  await page.waitForTimeout(1100);
}
const rescheduleToast = await page.locator('[role="status"]').allInnerTexts();
check("reschedule", rescheduleToast.some((t) => t.includes("تمت إعادة الجدولة")));

// patient create
await page.goto(`${base}/patients`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /مريض جديد/ }).first().click();
await page.getByPlaceholder("مثال: أحمد محمود سليم").fill("Flow Test Patient");
await page.getByPlaceholder("01xxxxxxxxx").fill("01009998877");
await page.getByRole("button", { name: /حفظ المريض/ }).click();
await page.waitForTimeout(1000);
const created = db.prepare("SELECT COUNT(*) c FROM patients WHERE name = ?").get("Flow Test Patient").c;
check("patient create", created === 1);

// CSV export
const csv = await page.request.get(`${base}/api/dashboard/export?days=7`);
check("csv export", csv.status() === 200 && (csv.headers()["content-type"] || "").includes("text/csv"));

// doctor access
const dctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "ar-EG" });
const dpage = await dctx.newPage();
await dpage.goto(`${base}/login`, { waitUntil: "networkidle" });
await dpage.getByText("طبيب", { exact: true }).first().click();
await dpage.waitForURL("**/today");
await dpage.goto(`${base}/risk`, { waitUntil: "networkidle" });
const riskPath = new URL(dpage.url()).pathname;
await dpage.goto(`${base}/dashboard`, { waitUntil: "networkidle" });
const dashPath = new URL(dpage.url()).pathname;
check("doctor blocked from risk/dashboard", riskPath === "/today" && dashPath === "/today");

// manager settings
await dpage.goto(`${base}/login`, { waitUntil: "networkidle" });
// already logged in as doctor -> redirect; use a fresh context
const mctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "ar-EG" });
const mpage = await mctx.newPage();
await mpage.goto(`${base}/login`, { waitUntil: "networkidle" });
await mpage.getByText("مدير العيادة").first().click();
await mpage.waitForURL("**/today");
await mpage.goto(`${base}/settings?tab=thresholds`, { waitUntil: "networkidle" });
const thresholdInputs = await mpage.locator('input[dir="ltr"]').count();
await mpage.locator('input[dir="ltr"]').first().fill("38");
await mpage.getByRole("button", { name: /حفظ العتبات/ }).click();
await mpage.waitForTimeout(1000);
const settingsToast = await mpage.locator('[role="status"]').allInnerTexts();
check("manager thresholds save", thresholdInputs === 2 && settingsToast.some((t) => t.includes("عتبات الخطورة")));

check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
