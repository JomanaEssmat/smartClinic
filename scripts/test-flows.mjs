import { chromium } from "playwright";

const base = "http://localhost:3000";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "ar-EG" });
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("WebSocket")) console.log("CONSOLE", m.text().slice(0, 200)); });

await page.goto(`${base}/login`, { waitUntil: "networkidle" });
await page.getByText("الاستقبال").first().click();
await page.waitForURL("**/today");
await page.waitForTimeout(800);

// 1. Booking flow
await page.getByRole("button", { name: /موعد جديد/ }).first().click();
await page.waitForTimeout(400);
await page.getByPlaceholder("ابحث بالاسم أو الموبايل…").fill("أحمد");
await page.waitForTimeout(700);
const resultButtons = page.locator('[role="dialog"] button').filter({ hasText: "أحمد" });
console.log("search results:", await resultButtons.count());
await resultButtons.first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /التالي: اختيار الموعد/ }).click();
await page.waitForTimeout(900);
const slotButtons = page.locator('[role="dialog"] button:not([disabled])').filter({ hasText: /:/ });
console.log("available slots:", await slotButtons.count());
await slotButtons.first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /التالي: مراجعة/ }).click();
await page.waitForTimeout(1200);
const previewText = await page.locator('[role="dialog"]').innerText();
console.log("preview contains risk:", previewText.includes("تقييم الخطورة"));
await page.getByRole("button", { name: /تأكيد الحجز/ }).click();
await page.waitForTimeout(1200);
const toast = await page.locator('[role="status"]').innerText().catch(() => "no toast");
console.log("toast:", toast.replace(/\n/g, " | "));
await page.screenshot({ path: "/tmp/render/booking_done.png" });

// 2. Status change on a booked card
await page.goto(`${base}/today`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const bookedCard = page.locator('div[role="button"][tabindex="0"]').filter({ hasText: "محجوز" }).first();
console.log("booked cards:", await bookedCard.count());
await bookedCard.locator("button").first().click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /مكتمل/ }).first().click();
await page.waitForTimeout(1200);
console.log("status toast:", (await page.locator('[role="status"]').innerText().catch(() => "none")).replace(/\n/g, " | "));

// 3. Risk action
await page.goto(`${base}/risk`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const callBtn = page.locator('table button[title="مكالمة تأكيد"]').first();
console.log("call buttons:", await callBtn.count());
await callBtn.click();
await page.waitForTimeout(900);
console.log("risk toast:", (await page.locator('[role="status"]').innerText().catch(() => "none")).replace(/\n/g, " | "));

// 4. Reschedule
await page.goto(`${base}/today`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const futureCard = page.locator('div[role="button"][tabindex="0"]').filter({ hasText: "محجوز" }).first();
console.log("future cards:", await futureCard.count());
await futureCard.click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: /إعادة جدولة/ }).first().click();
await page.waitForTimeout(900);
const slotBtn = page.locator('[role="dialog"] button:not([disabled])').filter({ hasText: /:/ }).first();
console.log("reschedule slots:", await slotBtn.count());
await slotBtn.click();
await page.getByRole("button", { name: /تأكيد الموعد الجديد/ }).click();
await page.waitForTimeout(1000);
console.log("reschedule toast:", (await page.locator('[role="status"]').innerText().catch(() => "none")).replace(/\n/g, " | "));

// 5. Settings threshold save
await page.goto(`${base}/settings?tab=thresholds`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const mediumInput = page.locator('input[label="عتبة المتوسط (%)"]');
console.log("threshold inputs:", await page.locator('input[dir="ltr"]').count());
await page.locator('input[dir="ltr"]').first().fill("35");
await page.getByRole("button", { name: /حفظ العتبات/ }).click();
await page.waitForTimeout(900);
console.log("settings toast:", (await page.locator('[role="status"]').innerText().catch(() => "none")).replace(/\n/g, " | "));

await browser.close();
