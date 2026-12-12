import { chromium } from "playwright-core";

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
html,body{margin:0;width:1200px;height:630px;background:#f2efe4;color:#171512;font-family:Georgia,'Times New Roman',serif;overflow:hidden}
.tape{height:38px;background:#171512;color:#c6f24e;font:12px/38px ui-monospace,Menlo,monospace;letter-spacing:.08em;white-space:nowrap;overflow:hidden;padding-left:22px}
.wrap{height:592px;padding:30px 44px 26px;display:flex;flex-direction:column;justify-content:space-between}
.top{display:flex;justify-content:space-between;font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:#6d675b}
.main{display:flex;justify-content:space-between;align-items:center;gap:24px}
.left{max-width:830px}
h1{font-size:158px;line-height:.82;letter-spacing:-.06em;font-weight:500;margin:0 0 18px}
.lede{font-size:38px;line-height:1.06;letter-spacing:-.03em;margin:0 0 14px;color:#171512}
.lede em{color:#c2410c;font-style:italic}
.sub{font-size:20px;line-height:1.35;margin:0;color:#3b372f;max-width:720px}
.seal{width:196px;height:196px;border-radius:50%;background:#c6f24e;border:2px solid #171512;box-shadow:9px 9px 0 #171512;display:flex;flex-direction:column;align-items:center;justify-content:center;transform:rotate(-8deg);flex:0 0 auto}
.seal span{font:10px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.16em;text-transform:uppercase}
.seal strong{font-size:26px;letter-spacing:-.02em;margin:4px 0}
.bottom{display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid #171512;padding-top:12px;font:11px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.1em;text-transform:uppercase;color:#6d675b}
.bottom .accent{color:#c2410c}
</style></head><body>
<div class="tape">TSLAc $351.54 / USD &nbsp;·&nbsp; GOOGLc $271.48 / USD &nbsp;·&nbsp; NFLXc $62.22 / USD &nbsp;·&nbsp; AMDc $422.17 / USD &nbsp;·&nbsp; TSLAc $351.54 / USD &nbsp;·&nbsp; GOOGLc $271.48 / USD</div>
<div class="wrap">
  <div class="top"><span>Stocks Maxxing Season · Agentic Stock Finance</span><span>Base Sepolia · Testnet</span></div>
  <div class="main">
    <div class="left">
      <h1>Mandate</h1>
      <p class="lede">Agents move money.<br/><em>Mandates move limits.</em></p>
      <p class="sub">Onchain guardrails for agents that trade tokenized stocks on Base. The agent proposes. The contract decides.</p>
    </div>
    <div class="seal"><span>Enforced</span><strong>ONCHAIN</strong><span>38 · 0</span></div>
  </div>
  <div class="bottom"><span>The agent proposes.</span><span class="accent">The contract decides.</span><span>mandate-smoky.vercel.app</span></div>
</div>
</body></html>`;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.waitForTimeout(400);
await page.screenshot({ path: "public/og.png" });
await browser.close();
console.log("wrote public/og.png");
