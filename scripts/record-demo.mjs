import { chromium } from "playwright-core";

const PROD = "https://mandate-smoky.vercel.app/";
const VIDEO_DIR = "/tmp/mandate-video";

const title = `<!doctype html><html><head><style>
html,body{margin:0;height:100%;background:#f2efe4;color:#171512;font-family:Georgia,'Times New Roman',serif;}
.wrap{height:100%;display:flex;flex-direction:column;justify-content:space-between;padding:56px 64px;box-sizing:border-box;}
.top{display:flex;justify-content:space-between;font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:#6d675b;}
.mid{max-width:920px;}
.kicker{font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.16em;text-transform:uppercase;color:#c2410c;margin-bottom:18px;}
h1{font-size:136px;line-height:.9;letter-spacing:-.06em;font-weight:500;margin:0 0 22px;}
.lede{font-size:31px;line-height:1.18;letter-spacing:-.02em;margin:0;}
.rule{height:1px;background:#171512;margin:28px 0;}
.meta{display:flex;justify-content:space-between;font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:#6d675b;}
.accent{color:#c2410c;}
</style></head><body><div class="wrap">
<div class="top"><span>Base · Agentic Stock Finance</span><span>Stocks Maxxing Season</span></div>
<div class="mid"><div class="kicker">Onchain mandate account</div><h1>Mandate</h1><p class="lede">Guardrails for agents that trade tokenized stocks.</p><div class="rule"></div><div class="meta"><span>The agent proposes.</span><span class="accent">The contract decides.</span></div></div>
<div class="top"><span>Base Sepolia · testnet</span><span>No real funds</span></div>
</div></body></html>`;

const end = `<!doctype html><html><head><style>
html,body{margin:0;height:100%;background:#f2efe4;color:#171512;font-family:Georgia,'Times New Roman',serif;}
.wrap{height:100%;display:flex;flex-direction:column;justify-content:space-between;padding:56px 64px;box-sizing:border-box;}
.top{display:flex;justify-content:space-between;font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:#6d675b;}
.mid{max-width:980px;}
.kicker{font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.16em;text-transform:uppercase;color:#c2410c;margin-bottom:18px;}
h1{font-size:136px;line-height:.9;letter-spacing:-.06em;font-weight:500;margin:0 0 22px;}
.lede{font-size:34px;line-height:1.15;letter-spacing:-.025em;margin:0;}
.rule{height:1px;background:#171512;margin:30px 0;}
.meta{display:flex;justify-content:space-between;font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:#6d675b;}
.accent{color:#c2410c;}
</style></head><body><div class="wrap">
<div class="top"><span>Live on Base Sepolia</span><span>Agentic Stock Finance</span></div>
<div class="mid"><div class="kicker">Onchain mandate account</div><h1>Mandate</h1><p class="lede">The agent proposes.<br/><span class="accent">The contract decides.</span></p><div class="rule"></div><div class="meta"><span>mandate-smoky.vercel.app</span><span>github.com/itzebe/mandate</span></div></div>
<div class="top"><span>Testnet only</span><span>No real funds</span></div>
</div></body></html>`;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: VIDEO_DIR, size: { width: 1280, height: 720 } },
  deviceScaleFactor: 1,
});

const page = await context.newPage();
await page.setContent(title);
await page.waitForTimeout(7000);

await page.goto(PROD, { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(2500);

await page.addStyleTag({
  content: `
  #demo-cursor{position:fixed;left:0;top:0;width:14px;height:14px;border:2px solid #c2410c;border-radius:50%;background:rgba(194,65,12,.18);z-index:99999;pointer-events:none;transform:translate(-100px,-100px);transition:width .12s,height .12s,background .12s;}
  #demo-cursor.click{width:26px;height:26px;background:rgba(194,65,12,.35);}
  #demo-caption{position:fixed;left:0;right:0;bottom:0;background:#f2efe4;border-top:1px solid #171512;color:#171512;font:15px/1.35 Georgia,serif;padding:14px 24px 16px;z-index:99998;pointer-events:none;box-sizing:border-box;}
  #demo-caption b{font:10px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:#c2410c;display:block;margin-bottom:4px;}
  #demo-label{position:fixed;left:24px;top:18px;background:#f2efe4;border:1px solid #171512;color:#171512;font:9px/1 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;padding:7px 9px;z-index:99998;pointer-events:none;}
  #demo-progress{position:fixed;left:0;top:0;height:3px;background:#c2410c;z-index:99999;width:0;pointer-events:none;transition:width .3s linear;}
  `,
});

await page.evaluate(() => {
  const cursor = document.createElement("div");
  cursor.id = "demo-cursor";
  document.body.append(cursor);
  const cap = document.createElement("div");
  cap.id = "demo-caption";
  cap.innerHTML = "<b>Mandate</b>";
  document.body.append(cap);
  const label = document.createElement("div");
  label.id = "demo-label";
  label.textContent = "00 / HERO";
  document.body.append(label);
  const bar = document.createElement("div");
  bar.id = "demo-progress";
  document.body.append(bar);
  window.addEventListener("mousemove", (e) => {
    cursor.style.transform = `translate(${e.clientX - 7}px,${e.clientY - 7}px)`;
  });
  window.addEventListener("mousedown", () => cursor.classList.add("click"));
  window.addEventListener("mouseup", () => cursor.classList.remove("click"));
});

async function scene(label, caption, progress) {
  await page.evaluate(
    ({ label, caption, progress }) => {
      document.getElementById("demo-label").textContent = label;
      const cap = document.getElementById("demo-caption");
      cap.innerHTML = "<b>Mandate</b>";
      cap.append(document.createTextNode(caption));
      document.getElementById("demo-progress").style.width = `${progress}%`;
    },
    { label, caption, progress }
  );
}

async function moveClick(locator) {
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const box = await locator.boundingBox();
  if (!box) {
    await locator.click();
    return;
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps: 22 });
  await page.waitForTimeout(350);
  await page.mouse.click(x, y);
}

await scene("01 / HERO", "An agent with a wallet. A human with a mandate.", 8);
await page.waitForTimeout(3000);

const demoBtn = page.getByRole("button", { name: /Run the 60-second demo/ }).first();
await moveClick(demoBtn);
await page.waitForTimeout(2500);
await scene("02 / PROPOSAL", "The agent proposes a sourced allocation.", 20);
await page.waitForTimeout(8000);

await page.getByText("3 allowed", { exact: false }).first().waitFor({ timeout: 90000 });
await page.waitForTimeout(2000);
await scene("03 / ENFORCEMENT", "Three buys pass. Four violations revert.", 35);
await page.waitForTimeout(9000);

await page.mouse.wheel(0, 320);
await page.waitForTimeout(4000);
await scene("03 / ENFORCEMENT", "Per-trade, daily, allowlist, revoked: the contract refuses.", 45);
await page.waitForTimeout(6000);

await page.locator("#onchain-title").scrollIntoViewIfNeeded();
await page.waitForTimeout(1500);
await scene("04 / LIVE PROOF", "Read the live Base Sepolia mandate from chain.", 56);
const verify = page.getByRole("button", { name: /Verify the live mandate/ }).first();
await moveClick(verify);
await page.waitForTimeout(8000);
await scene("04 / LIVE PROOF", "$5/trade · $12/day · $20 portfolio · 40% · 4 stocks.", 66);
await page.waitForTimeout(6000);

await page.locator(".wallet-panel").scrollIntoViewIfNeeded();
await page.waitForTimeout(1500);
await scene("05 / WALLET PATH", "Judges can test with a wallet too.", 76);
const burner = page.getByRole("button", { name: /burner test wallet/ }).first();
await moveClick(burner);
await page.waitForTimeout(4000);
await scene("05 / WALLET PATH", "Create a burner, get testnet ETH, deploy, fund, and buy.", 86);
await page.waitForTimeout(8000);

await page.locator("#faq").scrollIntoViewIfNeeded();
await page.waitForTimeout(1500);
await scene("06 / WHY ONCHAIN", "A system prompt is not a control. The contract is.", 93);
const why = page.locator("summary", { hasText: "Why onchain" }).first();
await moveClick(why);
await page.waitForTimeout(7000);

await page.setContent(end);
await page.waitForTimeout(12000);

const video = page.video();
await context.close();
const raw = await video.path();
console.log("RAW_VIDEO=" + raw);
await browser.close();
