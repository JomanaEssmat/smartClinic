import { chromium } from "playwright";
import fs from "node:fs";

const base = process.env.BASE_URL || "http://localhost:3000";
const outDir = "/tmp/render";
fs.mkdirSync(outDir, { recursive: true });

const role = process.argv[2] || "reception";
const paths = process.argv.slice(3);
const ROLE_LABEL = {
  reception: "الاستقبال",
  manager: "مدير العيادة",
  doctor: "طبيب",
  admin: "مدير النظام",
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
  locale: "ar-EG",
});
const page = await context.newPage();

await page.goto(`${base}/login`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: new RegExp(ROLE_LABEL[role]) }).first().click();
await page.waitForURL("**/today", { timeout: 15000 });
await page.waitForTimeout(1200);

for (const p of paths.length ? paths : ["/today"]) {
  await page.goto(`${base}${p}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const name = p === "/" ? "home" : p.replace(/^\//, "").replace(/[/?=&]/g, "_") || "home";
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true });
  console.log("shot", p);
}

await browser.close();
