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

  const allowedCount = sim ? sim.actions.filter((a) => a.status === "allowed").length : null;
  const blockedCount = sim ? sim.actions.filter((a) => a.status === "blocked").length : null;

  return (
    <main className="shell">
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
        <nav className="nav" aria-label="Network and docs">
          <span className="pill live">Base Sepolia · testnet</span>
          <a className="pill" href="/BLUEPRINT.md" target="_blank" rel="noreferrer">Blueprint</a>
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

      <div className="desk">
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
                  <span className="src">deterministic allocation · model summary</span>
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

          <div className="block">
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
          <h3 id="onchain-title" className="panel-title">Deploy the full testnet stack</h3>
          <p className="sub">
            One wallet flow deploys tUSDC, mock stock tokens, a real constant-product AMM with seeded liquidity, and the MandateAccount on Base Sepolia. You get 10,000 tUSDC.
          </p>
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
            {" · "}account holds 95 tUSDC + 0.0141829 TSLAc
          </div>
        </div>
      </section>

      <footer className="foot">
        <span>Token list: <code>{tokenSource || "coinbase-api"}</code> (Coinbase read-only).</span>
        <span>Local simulation runs the compiled <code>MandateAccount</code> bytecode; nothing is broadcast.</span>
        <span>Sepolia execution uses a testnet AMM seeded at the live mainnet reference mid.</span>
        <span>Weight is measured against the declared portfolio cap, not a live NAV oracle. Not investment advice. 18+, outside the US.</span>
      </footer>
    </main>
  );
}
