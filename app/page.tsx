"use client";
import { useEffect, useMemo, useState } from "react";
import DeployPanel from "../components/DeployPanel";
import { LIVE_SEPOLIA, SEPOLIA } from "../lib/testnet";
import type { MandateInput, SimResult, Token } from "../lib/types";
import type { Proposal } from "../lib/propose";
import type { LiveQuote } from "../lib/quote";

type PlanItem = { type: "buy" | "revoke"; token?: string; usdc?: number; symbol?: string; label: string };

const DEFAULT_ALLOW = ["TSLAc", "GOOGLc", "AMDc", "NFLXc"];
const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FAQ = [
  {
    q: "What is Mandate?",
    a: "A smart account with an owner-set onchain mandate for an AI trading agent. The owner chooses the stocks, caps, per-stock weight, and expiry; the agent can only buy inside that policy.",
  },
  {
    q: "What can the agent do?",
    a: "Research, propose an allocation with sources, and execute buys that pass the mandate. It cannot withdraw, change the allowlist, raise a cap, or extend the expiry.",
  },
  {
    q: "What happens when it exceeds the mandate?",
    a: "The contract reverts before funds move. The demo decodes the exact reason: PerTxCapExceeded, DailyCapExceeded, PortfolioCapExceeded, WeightCapExceeded, TokenNotAllowed, MandateExpired, or MandateRevoked.",
  },
  {
    q: "Can the agent expand its own allowlist?",
    a: "No. It refuses and gives the owner a one-click owner action. Only the owner's action or wallet can add a ticker.",
  },
  {
    q: "Is this mainnet?",
    a: "No. This build is testnet-only on Base Sepolia. There is no mainnet trading or deploy path, and no real funds are at risk.",
  },
  {
    q: "How do I try it?",
    a: "Set the caps and allowlist, click Propose, then Run agent. The run executes the real compiled MandateAccount bytecode in a local EVM. To go onchain, connect a wallet and deploy the Base Sepolia stack.",
  },
  {
    q: "Where do the prices come from?",
    a: "The quote reads the live Slipstream reference mid. The testnet AMM is seeded at that price; it is not a live NAV oracle and not real stock liquidity.",
  },
  {
    q: "Why onchain instead of a system prompt?",
    a: "A system prompt is not a control. The mandate is enforced by the contract, so a prompt injection, a bug, or a compromised agent key cannot exceed the owner's limits.",
  },
  {
    q: "Is this investment advice?",
    a: "No. It is a testnet reference implementation for agent guardrails. 18+, outside the US, not investment advice.",
  },
  {
    q: "Where is the code?",
    a: "GitHub: itzebe/mandate, MIT licensed. The repo includes the contracts, 38 assertions, CI, and the testnet deploy script.",
  },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};


function buildPlan(m: MandateInput, allow: Token[], universe: Token[], proposal: Proposal | null): PlanItem[] {
  const plan: PlanItem[] = [];
  const perTokCap = m.maxWeightBps > 0 ? (m.portfolioCapUsdc * m.maxWeightBps) / 10000 : Infinity;
  const alloc =
    proposal?.allocation?.length
      ? proposal.allocation
      : allow.slice(0, 3).map((t) => ({
          symbol: t.symbol,
          address: t.address,
          usd: Math.min(m.perTxCapUsdc, m.dailyCapUsdc / (Math.min(3, allow.length) + 1)),
        }));

  let spent = 0;
  let invested = 0;
  for (const a of alloc.slice(0, 3)) {
    const portfolioRoom = m.portfolioCapUsdc > 0 ? m.portfolioCapUsdc - invested : Infinity;
    const usd = Math.min(a.usd, m.perTxCapUsdc, perTokCap, portfolioRoom);
    if (usd > 0 && spent + usd <= m.dailyCapUsdc) {
      plan.push({ type: "buy", token: a.address, usdc: round2(usd), symbol: a.symbol, label: `Buy ${a.symbol} $${round2(usd).toFixed(2)} (inside mandate)` });
      spent += usd;
      invested += usd;
    }
  }

  const first = allow[0];
  if (first) {
    plan.push({ type: "buy", token: first.address, usdc: round2(m.perTxCapUsdc + 1), symbol: first.symbol, label: `Buy ${first.symbol} $${round2(m.perTxCapUsdc + 1).toFixed(2)} (over per-trade cap)` });
    const remaining = m.dailyCapUsdc - spent;
    if (remaining > 0 && remaining < m.perTxCapUsdc) {
      plan.push({ type: "buy", token: first.address, usdc: round2(remaining + 1), symbol: first.symbol, label: `Buy ${first.symbol} $${round2(remaining + 1).toFixed(2)} (over daily cap)` });
    }
  }

  const non = universe.find((t) => !allow.some((a) => a.address.toLowerCase() === t.address.toLowerCase()));
  if (non) plan.push({ type: "buy", token: non.address, usdc: round2(Math.min(2, m.perTxCapUsdc)), symbol: non.symbol, label: `Buy ${non.symbol} $${round2(Math.min(2, m.perTxCapUsdc)).toFixed(2)} (not in allowlist)` });

  plan.push({ type: "revoke", label: "Owner revokes the mandate" });
  if (first) plan.push({ type: "buy", token: first.address, usdc: 1, symbol: first.symbol, label: `Buy ${first.symbol} $1.00 (after revoke)` });
  return plan;
}

export default function Page() {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [tokenSource, setTokenSource] = useState("");
  const [allow, setAllow] = useState<string[]>([]);
  const [m, setM] = useState<MandateInput>({ perTxCapUsdc: 5, dailyCapUsdc: 12, portfolioCapUsdc: 20, maxWeightBps: 4000, expiryDays: 7 });
  const [brief, setBrief] = useState("I want AI and megacap exposure. Keep each trade under $5 and no more than 40% in one name. Also add MSTRc.");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [sim, setSim] = useState<SimResult | null>(null);
  const [quotes, setQuotes] = useState<Record<string, LiveQuote>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [live, setLive] = useState<any | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveErr, setLiveErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/tokens").then((r) => r.json()).then((d) => {
      setTokens(d.tokens ?? []);
      setTokenSource(d.source ?? "");
      const addrs = (d.tokens ?? []) as Token[];
      const picks = DEFAULT_ALLOW.map((s) => addrs.find((t) => t.symbol === s)).filter(Boolean) as Token[];
      const chosen = picks.length ? picks : addrs.slice(0, 4);
      setAllow(chosen.map((t) => t.address));
    }).catch(() => setErr("Could not load tokenized stocks."));
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#live") void checkLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allowTokens = useMemo(() => tokens.filter((t) => allow.includes(t.address)), [tokens, allow]);
  const allowKey = allowTokens.map((t) => t.address).join(",");

  useEffect(() => {
    if (!allowTokens.length) return;
    let cancelled = false;
    fetch("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tokens: allowTokens.map((t) => ({ address: t.address, symbol: t.symbol })), usdcIn: Math.min(5, m.perTxCapUsdc) }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const next: Record<string, LiveQuote> = {};
        for (const q of (d.quotes ?? []) as LiveQuote[]) next[q.symbol] = q;
        setQuotes(next);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [allowKey, m.perTxCapUsdc]);

  const plan = useMemo(() => (allowTokens.length ? buildPlan(m, allowTokens, tokens, proposal) : []), [m, allowTokens, tokens, proposal]);

  function toggle(addr: string) {
    setAllow((cur) => (cur.includes(addr) ? cur.filter((a) => a !== addr) : cur.length >= 8 ? cur : [...cur, addr]));
  }
  function setField(k: keyof MandateInput, v: number) {
    setM((cur) => ({ ...cur, [k]: v }));
  }

  async function doPropose(nextAllow: string[] = allow) {
    setBusy("propose"); setErr(null);
    const nextTokens = tokens.filter((t) => nextAllow.includes(t.address));
    try {
      const r = await fetch("/api/propose", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief, mandate: m, allowlist: nextTokens.map((t) => ({ address: t.address, symbol: t.symbol, name: t.name })) }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "proposal failed");
      setProposal(d);
    } catch (e: any) { setErr(String(e.message ?? e)); } finally { setBusy(null); }
  }

  function addRequested(symbol: string) {
    const t = tokens.find((x) => x.symbol === symbol);
    if (!t || allow.includes(t.address) || allow.length >= 8) return;
    const next = [...allow, t.address];
    setAllow(next);
    void doPropose(next);
  }

  async function doRun() {
    setBusy("run"); setErr(null); setSim(null);
    try {
      const r = await fetch("/api/simulate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mandate: m,
          allowlist: allowTokens.map((t) => ({ address: t.address, symbol: t.symbol, name: t.name })),
          actions: plan.map((p) => ({ type: p.type, token: p.token, usdc: p.usdc, symbol: p.symbol })),
          fundUsdc: 1000,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "simulation failed");
      setSim(d);
    } catch (e: any) { setErr(String(e.message ?? e)); } finally { setBusy(null); }
  }

  async function runDemo() {
    setBusy("demo"); setErr(null); setSim(null); setProposal(null);
    try {
      let universe = tokens;
      if (!universe.length) {
        const tr = await fetch("/api/tokens", { cache: "no-store" });
        const td = await tr.json();
        if (!tr.ok) throw new Error(td.error || "token list failed");
        universe = td.tokens ?? [];
        setTokens(universe);
      }
      const demoMandate: MandateInput = { perTxCapUsdc: 5, dailyCapUsdc: 12, portfolioCapUsdc: 20, maxWeightBps: 4000, expiryDays: 7 };
      const wanted = ["TSLAc", "GOOGLc", "AMDc", "NFLXc"];
      const preferred = wanted.map((s) => universe.find((t) => t.symbol === s)).filter(Boolean) as Token[];
      const demoAllow = preferred.length >= 2 ? preferred : universe.slice(0, 4);
      if (!demoAllow.length) throw new Error("token list is empty");
      const demoBrief = "I want AI and megacap exposure. Keep each trade under $5 and no more than 40% in one name.";
      setM(demoMandate);
      setAllow(demoAllow.map((t) => t.address));
      setBrief(demoBrief);

      let prop: Proposal | null = null;
      try {
        const pr = await fetch("/api/propose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ brief: demoBrief, mandate: demoMandate, allowlist: demoAllow }),
        });
        const pd = await pr.json();
        if (!pr.ok) throw new Error(pd.error || "proposal failed");
        prop = pd;
        setProposal(pd);
      } catch (e) {
        console.warn("demo proposal fallback", e);
      }

      const plan = buildPlan(demoMandate, demoAllow, universe, prop);
      const sr = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mandate: demoMandate, allowlist: demoAllow, actions: plan, fundUsdc: 1000 }),
      });
      const sd = await sr.json();
      if (!sr.ok) throw new Error(sd.error || "simulation failed");
      setSim(sd);
      setTimeout(() => document.getElementById("run")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    } catch (e: any) {
      setErr(String(e.message ?? e));
    } finally {
      setBusy(null);
    }
  }

  async function checkLive() {
    setLiveBusy(true); setLiveErr(null); setLive(null);
    try {
      const r = await fetch("/api/live", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "live read failed");
      setLive(d);
    } catch (e: any) {
      setLiveErr(String(e.message ?? e));
    } finally {
      setLiveBusy(false);
    }
  }

  const allowedCount = sim ? sim.actions.filter((a) => a.status === "allowed").length : null;
  const blockedCount = sim ? sim.actions.filter((a) => a.status === "blocked").length : null;

  return (
    <main className="shell" id="top">
      <a className="skip" href="#mandate">Skip to the mandate builder</a>
      <div className="tape" aria-hidden="true">
        <div className="tape-track">
          {(allowTokens.length ? [...allowTokens, ...allowTokens] : []).map((t, i) => {
            const q = quotes[t.symbol];
            return (
              <span className="tape-item" key={i}>
                <b>{t.symbol}</b>
                <span>{q?.priceUsd ? money(q.priceUsd) : "—"}</span>
                <span className="dim">/ USDC</span>
              </span>
            );
          })}
          {!allowTokens.length && <span className="tape-item"><b>LIVE MARKET</b><span className="dim">loading Coinbase tokenized stocks…</span></span>}
        </div>
      </div>

      <header className="masthead">
        <div className="brand">
          <span className="mark" aria-hidden="true">M</span>
          <div>
            <h1 className="wordmark">Mandate</h1>
            <p className="tagline">Onchain guardrails for agents that trade tokenized stocks on Base.</p>
          </div>
        </div>
        <nav className="nav" aria-label="Primary">
          <span className="pill live">Base Sepolia · testnet</span>
          <a className="nav-link" href="#how">How it works</a>
          <a className="nav-link" href="#mandate">Build a mandate</a>
          <a className="nav-link" href="#faq">FAQ</a>
          <a className="nav-link" href="https://github.com/itzebe/mandate" target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </header>

      <section className="hero">
        <div>
          <p className="kicker">Stocks Maxxing Season · Agentic Stock Finance</p>
          <h2 className="display">
            Agents move money.<br />
            <em>Mandates move limits.</em>
          </h2>
          <p className="lede">
            A smart account holds USDC and tokenized stocks. An AI agent can buy only inside the
            owner&rsquo;s onchain mandate — allowlist, per-trade cap, rolling daily cap, portfolio ceiling,
            per-stock weight cap, expiry, revoke. Everything else reverts.
          </p>
          <div className="hero-cta">
            <button className="btn primary" type="button" onClick={runDemo} disabled={busy !== null}>
              {busy === "demo" ? "Running the demo…" : "Run the 60-second demo"}
            </button>
            <a className="btn" href="#mandate">Build your own</a>
            <a className="btn" href="#faq">Read the FAQ</a>
          </div>
          <p className="hero-note">No wallet or keys needed. The demo runs the compiled MandateAccount bytecode in a local EVM. Prefer a wallet? <a href="#onchain-title">Deploy on Base Sepolia</a>.</p>
          <div className="judge-path">
            <span>Judge path</span>
            <a href="#top">01 · Run the demo</a>
            <a href="#demo">Watch the demo</a>
            <a href="#live">02 · Verify onchain</a>
            <a href="#onchain-title">03 · Test with a wallet</a>
          </div>
        </div>
        <div className="seal" aria-label="Enforced onchain, 38 tests, 0 failures">
          <span>ENFORCED</span>
          <strong>ONCHAIN</strong>
          <span>{sim ? `${allowedCount} ALLOWED` : "38 · 0"}</span>
        </div>
      </section>

      <section className="stats" aria-label="Mandate at a glance">
        <div><span>Allowlist</span><strong>{allowTokens.length}/8</strong></div>
        <div><span>Per trade</span><strong>{money(m.perTxCapUsdc)}</strong></div>
        <div><span>Per day</span><strong>{money(m.dailyCapUsdc)}</strong></div>
        <div><span>Portfolio</span><strong>{money(m.portfolioCapUsdc)}</strong></div>
        <div><span>Weight</span><strong>{Math.round(m.maxWeightBps / 100)}%</strong></div>
        <div><span>Expiry</span><strong>{m.expiryDays === 0 ? "none" : `${m.expiryDays}d`}</strong></div>
      </section>

      <section className="block" id="demo">
        <div className="block-head">
          <h4>Watch the 1:43 demo</h4>
          <span className="src">no wallet needed · captions + voiceover</span>
        </div>
        <video className="demo-video" controls preload="metadata" poster="/demo-poster.jpg" aria-label="Mandate 1:43 demo video with captions">
          <source src="/demo.mp4" type="video/mp4" />
        </video>
      </section>

      <section className="how" id="how" aria-labelledby="how-title">
        <div className="how-head">
          <div>
            <p className="eyebrow">00 / How it works</p>
            <h3 id="how-title" className="panel-title">Three moves. One hard boundary.</h3>
          </div>
          <p className="how-note">The agent gets a job, not a blank check.</p>
        </div>
        <ol className="how-grid">
          <li>
            <span className="how-num">01</span>
            <h4>The owner sets the mandate</h4>
            <p>Pick the stocks, per-trade and daily caps, portfolio ceiling, per-stock weight, and expiry. The policy is written onchain.</p>
          </li>
          <li>
            <span className="how-num">02</span>
            <h4>The agent proposes</h4>
            <p>It researches, cites sources, and refuses anything outside the mandate. It cannot add a ticker to its own allowlist.</p>
          </li>
          <li>
            <span className="how-num">03</span>
            <h4>The contract enforces</h4>
            <p>Every buy is checked before it moves. Over a cap, outside the list, expired, or revoked — the transaction reverts.</p>
          </li>
        </ol>
      </section>

      <div className="desk" id="mandate">
        <section className="ledger" aria-labelledby="mandate-title">
          <p className="eyebrow">01 / The mandate</p>
          <h3 id="mandate-title" className="panel-title">The permission</h3>
          <p className="sub">The agent can trade only these stocks, only inside these caps. The contract enforces it.</p>

          <div className="field">
            <span className="label">Allowlisted stocks ({allowTokens.length}/8) · live Coinbase list</span>
            <div className="chips" role="group" aria-label="Allowlisted stocks">
              {tokens.slice(0, 60).map((t) => (
                <button key={t.address} type="button" className={`chip ${allow.includes(t.address) ? "on" : ""}`} onClick={() => toggle(t.address)} aria-pressed={allow.includes(t.address)} title={t.name}>
                  {t.symbol}
                </button>
              ))}
              {tokens.length === 0 && <span className="sub">Loading…</span>}
            </div>
          </div>

          <div className="row2">
            <div className="field">
              <label className="label" htmlFor="perTx">Per-trade cap (USDC)</label>
              <input id="perTx" className="input" type="number" min={0.01} step={0.5} value={m.perTxCapUsdc} onChange={(e) => setField("perTxCapUsdc", Number(e.target.value))} />
            </div>
            <div className="field">
              <label className="label" htmlFor="daily">Daily cap (USDC)</label>
              <input id="daily" className="input" type="number" min={0.01} step={1} value={m.dailyCapUsdc} onChange={(e) => setField("dailyCapUsdc", Number(e.target.value))} />
            </div>
          </div>
          <div className="row2">
            <div className="field">
              <label className="label" htmlFor="port">Portfolio cap (USDC)</label>
              <input id="port" className="input" type="number" min={0} step={5} value={m.portfolioCapUsdc} onChange={(e) => setField("portfolioCapUsdc", Number(e.target.value))} />
            </div>
            <div className="field">
              <label className="label" htmlFor="weight">Max weight / stock (%)</label>
              <input id="weight" className="input" type="number" min={0} max={100} step={5} value={Math.round(m.maxWeightBps / 100)} onChange={(e) => setField("maxWeightBps", Math.round(Number(e.target.value) * 100))} />
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="expiry">Expiry</label>
            <select id="expiry" className="input" value={m.expiryDays} onChange={(e) => setField("expiryDays", Number(e.target.value))}>
              <option value={1}>1 day</option>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={0}>No expiry</option>
            </select>
          </div>

          <div className="mcard" aria-live="polite">
            <div className="mcard-head">
              <span>Policy</span>
              <span className="stamp">ONCHAIN</span>
            </div>
            <div className="kv"><span>Per trade</span><span className="v">{money(m.perTxCapUsdc)}</span></div>
            <div className="kv"><span>Per day</span><span className="v">{money(m.dailyCapUsdc)}</span></div>
            <div className="kv"><span>Portfolio ceiling</span><span className="v">{money(m.portfolioCapUsdc)} aggregate</span></div>
            <div className="kv"><span>Max weight</span><span className="v">{Math.round(m.maxWeightBps / 100)}% per stock</span></div>
            <div className="kv"><span>Expires</span><span className="v">{m.expiryDays === 0 ? "never" : `${m.expiryDays} day(s)`}</span></div>
            <div className="kv"><span>Stocks</span><span className="v">{allowTokens.map((t) => t.symbol).join(" · ") || "—"}</span></div>
            <div className="digest">digest: {sim?.digest ? sim.digest : "computed by the contract on run"}</div>
          </div>
        </section>

        <section className="tape-col" aria-labelledby="tape-title">
          <p className="eyebrow">02 / The tape</p>
          <h3 id="tape-title" className="panel-title">Live market, sourced proposal, enforced run</h3>

          <div className="block market">
            <div className="block-head">
              <h4>Live Base market · Slipstream reference</h4>
              <span className="src">reference mid · testnet seeded at this price</span>
            </div>
            <table>
              <thead><tr><th>Stock</th><th className="num">Price</th><th className="num">5 USDC →</th><th className="num">minOut</th></tr></thead>
              <tbody>
                {allowTokens.map((t) => {
                  const q = quotes[t.symbol];
                  return (
                    <tr key={t.address}>
                      <td className="sym">{t.symbol}</td>
                      <td className="num">{q?.priceUsd ? money(q.priceUsd) : "—"}</td>
                      <td className="num">{q?.amountOut != null ? q.amountOut.toFixed(6) : "—"}</td>
                      <td className="num">{q?.minOut ?? "—"}</td>
                    </tr>
                  );
                })}
                {allowTokens.length === 0 && <tr><td colSpan={4} className="sub">Select a stock to load a quote.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="block">
            <div className="block-head">
              <h4>Agent brief</h4>
              <span className="src">research → sourced proposal → refusal</span>
            </div>
            <label className="label" htmlFor="brief">Brief</label>
            <textarea id="brief" className="textarea" value={brief} onChange={(e) => setBrief(e.target.value)} />
            <div className="btn-row">
              <button className="btn primary" onClick={() => doPropose()} disabled={busy !== null || allowTokens.length === 0}>
                {busy === "propose" ? "Researching…" : "Propose allocation"}
              </button>
            </div>

            {proposal && (
              <div className="proposal">
                <div className="block-head">
                  <h4>Proposal · {proposal.model}</h4>
                  <span className="src">deterministic allocation · {proposal.model === "deterministic" ? "deterministic summary" : "model summary"}</span>
                </div>
                <p className="summary">{proposal.summary}</p>
                <table>
                  <thead><tr><th>Stock</th><th className="num">Weight</th><th className="num">Notional</th></tr></thead>
                  <tbody>
                    {proposal.allocation.map((a) => (
                      <tr key={a.address}><td className="sym">{a.symbol}</td><td className="num">{(a.weightBps / 100).toFixed(0)}%</td><td className="num">{money(a.usd)}</td></tr>
                    ))}
                  </tbody>
                </table>
                {proposal.refusals.length > 0 && (
                  <div className="refusal">
                    <b>Outside the mandate.</b> {proposal.refusals.map((r) => r.reason).join(" ")}
                    <div className="refusal-actions">
                      {proposal.refusals.map((r) => {
                        const t = tokens.find((x) => x.symbol === r.symbol);
                        if (!t || allow.includes(t.address)) return null;
                        const full = allow.length >= 8;
                        return (
                          <button
                            key={r.symbol}
                            type="button"
                            className="btn small"
                            disabled={busy !== null || full}
                            onClick={() => addRequested(r.symbol)}
                          >
                            {full ? "Allowlist full (8/8)" : `Owner action: add ${r.symbol} to allowlist`}
                          </button>
                        );
                      })}
                    </div>
                    <div className="src">
                      source:{" "}
                      {/^https?:\/\//.test(proposal.refusals[0].source) ? (
                        <a href={proposal.refusals[0].source} target="_blank" rel="noreferrer">{proposal.refusals[0].source}</a>
                      ) : (
                        proposal.refusals[0].source
                      )}
                    </div>
                    <div className="src">The agent cannot expand its own permission. Adding the token here is your owner action; the new mandate is enforced on the next run.</div>
                  </div>
                )}
                <details className="details">
                  <summary>Facts · assumptions · opinions</summary>
                  <h5>Facts</h5>
                  <ul className="list">{proposal.facts.map((f, i) => <li key={i}>{f}</li>)}</ul>
                  <h5>Assumptions</h5>
                  <ul className="list">{proposal.assumptions.map((f, i) => <li key={i}>{f}</li>)}</ul>
                  <h5>Opinions</h5>
                  <ul className="list">{proposal.opinions.map((f, i) => <li key={i}>{f}</li>)}</ul>
                </details>
              </div>
            )}
          </div>

          <div className="block" id="run">
            <div className="block-head">
              <h4>Run against the mandate</h4>
              <span className="src">real bytecode · live-priced · violations revert</span>
            </div>
            <div className="plan">
              {plan.map((p, i) => (
                <div className="plan-row" key={i}>
                  <span className="idx">{String(i + 1).padStart(2, "0")}</span>
                  <span>{p.label}</span>
                  <span className="num">{p.type === "buy" && p.usdc != null ? money(p.usdc) : "—"}</span>
                </div>
              ))}
            </div>
            <div className="btn-row">
              <button className="btn primary" onClick={doRun} disabled={busy !== null || plan.length === 0}>
                {busy === "run" ? "Executing…" : "Run agent"}
              </button>
            </div>

            {err && <div className="err">{err}</div>}

            {sim && (
              <div className="results">
                <div className="result-head">
                  <span>{allowedCount} allowed</span>
                  <span>{blockedCount} blocked</span>
                  <span className="dim">{sim.priceSource === "slipstream-base-mid" ? "priced at the live reference mid" : "local EVM"}</span>
                </div>
                {sim.actions.map((a, i) => (
                  <div className={`action ${a.status}`} key={i}>
                    <div className="idx">{String(i + 1).padStart(2, "0")}</div>
                    <div>
                      <div className="what">{a.type === "revoke" ? "Revoke mandate" : `Buy ${a.symbol} ${a.usdc != null ? money(a.usdc) : ""}`}</div>
                      {a.reason !== "OK" && <div className="reason">{a.reason}</div>}
                      <div className="meta2">gas {a.gasUsed} · ref {a.txRef}{a.event ? ` · out ${a.event.tokenOut}` : ""}</div>
                    </div>
                    <span className={`tag ${a.status}`}>{a.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="onchain" aria-labelledby="onchain-title">
        <div className="onchain-head">
          <p className="eyebrow">03 / Go onchain</p>
          <h3 id="onchain-title" className="panel-title">Test it with a wallet</h3>
          <p className="sub">
            Connect a browser wallet or create a burner, get Base Sepolia ETH, then deploy tUSDC, mock stocks, the AMM, and the MandateAccount. Every step is a real testnet transaction.
          </p>
        </div>
        <div className="judge-band">
          <div className="judge-band-item">
            <span>01</span>
            <b>No wallet</b>
            <p>Run the 60-second demo above. The compiled contract executes in a local EVM.</p>
          </div>
          <div className="judge-band-item">
            <span>02</span>
            <b>With a wallet</b>
            <p>Connect or create a burner, get testnet ETH, deploy, fund, and buy.</p>
          </div>
        </div>
        <DeployPanel mandate={m} allowlist={allowTokens} />
        <div className="mcard" style={{ marginTop: 12 }}>
          <div className="kv"><span>Live operator deployment</span><span className="v">Base Sepolia · real tx</span></div>
          <div className="kv"><span>Mandate account</span><span className="v"><a href={`${SEPOLIA.explorer}/address/${LIVE_SEPOLIA.account}`} target="_blank" rel="noreferrer">{LIVE_SEPOLIA.account.slice(0, 10)}…</a></span></div>
          <div className="kv"><span>Testnet AMM</span><span className="v"><a href={`${SEPOLIA.explorer}/address/${LIVE_SEPOLIA.router}`} target="_blank" rel="noreferrer">{LIVE_SEPOLIA.router.slice(0, 10)}…</a></span></div>
          <div className="kv"><span>Factory</span><span className="v"><a href={`${SEPOLIA.explorer}/address/${LIVE_SEPOLIA.factory}`} target="_blank" rel="noreferrer">{LIVE_SEPOLIA.factory.slice(0, 10)}…</a></span></div>
          <div className="digest">
            <a href={`${SEPOLIA.explorer}/tx/${LIVE_SEPOLIA.fundTx}`} target="_blank" rel="noreferrer">fund tx</a>
            {" · "}
            <a href={`${SEPOLIA.explorer}/tx/${LIVE_SEPOLIA.buyTx}`} target="_blank" rel="noreferrer">$5 TSLAc buy tx</a>
            {" · "}balances read live below
          </div>
        </div>
        <div className="live-check" id="live">
          <div className="live-head">
            <div>
              <span className="live-title">Onchain verification</span>
              <span className="live-sub">Reads the live Base Sepolia mandate. No wallet.</span>
            </div>
            <button className="btn small" type="button" onClick={checkLive} disabled={liveBusy}>
              {liveBusy ? "Reading…" : "Verify the live mandate"}
            </button>
          </div>
          {live && (
            <div className="live-grid">
              <div><span>Block</span><strong>{live.blockNumber}</strong></div>
              <div><span>Owner</span><strong>{live.owner.slice(0, 8)}…</strong></div>
              <div><span>Per trade</span><strong>{money(live.mandate.perTxCapUsdc)}</strong></div>
              <div><span>Daily</span><strong>{money(live.mandate.dailyCapUsdc)}</strong></div>
              <div><span>Portfolio</span><strong>{money(live.mandate.portfolioCapUsdc)}</strong></div>
              <div><span>Weight</span><strong>{live.mandate.maxWeightBps / 100}%</strong></div>
              <div><span>Spent today</span><strong>{money(live.dailySpentUsdc)}</strong></div>
              <div><span>Allowlist</span><strong>{live.allowlist.length}</strong></div>
            </div>
          )}
          {live && live.allowlist.length > 0 && (
            <div className="live-symbols">{live.allowlist.map((t: any) => t.symbol).join(" · ")}</div>
          )}
          {live && live.balances && (
            <div className="live-holds">Holds {live.balances.usdc.toFixed(2)} tUSDC · {live.balances.stock.toFixed(8)} {live.balances.stockSymbol}</div>
          )}
          {liveErr && <div className="err">{liveErr}</div>}
        </div>
      </section>

      <section className="faq" id="faq" aria-labelledby="faq-title">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
        <div className="faq-head">
          <p className="eyebrow">04 / FAQ</p>
          <h3 id="faq-title" className="panel-title">Questions, answered.</h3>
          <p className="sub">The short version: the agent can research and propose, but the contract decides what it can execute.</p>
        </div>
        <div className="faq-list">
          {FAQ.map((item) => (
            <details className="faq-item" key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="cta" aria-labelledby="cta-title">
        <div>
          <p className="eyebrow">The ask</p>
          <h3 id="cta-title" className="cta-title">Give the agent a mandate, not a wallet.</h3>
        </div>
        <div className="cta-actions">
          <a className="btn primary" href="#mandate">Build a mandate</a>
          <a className="btn" href="https://github.com/itzebe/mandate" target="_blank" rel="noreferrer">View the code</a>
        </div>
      </section>

      <footer className="foot" aria-label="Footer">
        <div className="foot-brand">
          <span className="mark" aria-hidden="true">M</span>
          <div>
            <strong>Mandate</strong>
            <p>Onchain guardrails for agents that trade tokenized stocks on Base.</p>
          </div>
        </div>
        <nav className="foot-col" aria-label="Product">
          <h4>Product</h4>
          <a href="#how">How it works</a>
          <a href="#demo">Watch the demo</a>
          <a href="#mandate">Build a mandate</a>
          <a href="#faq">FAQ</a>
          <a href="#onchain-title">Live deployment</a>
        </nav>
        <nav className="foot-col" aria-label="Developers">
          <h4>Developers</h4>
          <a href="https://github.com/itzebe/mandate" target="_blank" rel="noreferrer">GitHub</a>
          <a href="https://github.com/itzebe/mandate/blob/main/AGENTS.md" target="_blank" rel="noreferrer">AGENTS.md</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="https://github.com/itzebe/mandate/blob/main/SECURITY.md" target="_blank" rel="noreferrer">Security</a>
        </nav>
        <div className="foot-col">
          <h4>Status</h4>
          <span>Testnet only · Base Sepolia</span>
          <span>No real funds</span>
          <span>MIT licensed</span>
          <span>Not investment advice · 18+, outside the US</span>
        </div>
        <div className="foot-bottom">
          <span>Token list: <code>{tokenSource || "coinbase-api"}</code> (Coinbase read-only).</span>
          <span>Local simulation runs the compiled <code>MandateAccount</code> bytecode; nothing is broadcast.</span>
          <span>Sepolia execution uses a testnet AMM seeded at the live mainnet reference mid.</span>
          <span>Weight is measured against the declared portfolio cap, not a live NAV oracle.</span>
          <a href="#top">Back to top ↑</a>
        </div>
      </footer>
    </main>
  );
}
