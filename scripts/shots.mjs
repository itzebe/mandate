import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("https://mandate-smoky.vercel.app/", { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: "docs/screenshot-hero.png" });

await page.getByRole("button", { name: /Run the 60-second demo/ }).first().click();
await page.getByText("3 allowed", { exact: false }).first().waitFor({ timeout: 90000 });
await page.locator("#run").scrollIntoViewIfNeeded();
await page.waitForTimeout(900);
await page.screenshot({ path: "docs/screenshot-run.png" });

await page.locator("#onchain-title").scrollIntoViewIfNeeded();
await page.getByRole("button", { name: /Verify the live mandate/ }).first().click();
await page.locator(".live-grid").waitFor({ timeout: 60000 });
await page.locator("#live").scrollIntoViewIfNeeded();
await page.waitForTimeout(900);
await page.screenshot({ path: "docs/screenshot-live.png" });

await page.locator(".wallet-panel").scrollIntoViewIfNeeded();
await page.waitForTimeout(900);
await page.screenshot({ path: "docs/screenshot-wallet.png" });

await browser.close();
console.log("shots done");
