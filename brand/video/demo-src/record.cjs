// Records the PRE-HEDGE walkthrough segment by segment (CDP screencast frames + event log).
const { chromium } = require("playwright");
const fs = require("fs");
const bs58 = require("bs58").default || require("bs58");

const S = process.argv[2];
const ONLY = process.argv[3] ? process.argv[3].split(",") : null;
const script = JSON.parse(fs.readFileSync(`${S}/script.json`, "utf8"));
const DUR = JSON.parse(fs.readFileSync(`${S}/vo/durations.json`, "utf8"));
const CAP = Object.fromEntries(Object.values(script).flat().map((l) => [l.id, l.cap]));
const VIEW = { width: 1920, height: 1080 }; // body is zoomed 1.2x => same layout as 1600x900, captured at 1080p
const MAIN = "http://localhost:3100", TEST = "http://localhost:3101";
const BURNER = bs58.encode(Uint8Array.from(JSON.parse(fs.readFileSync(`${S}/demo-wallet.json`, "utf8"))));
const HOLDER = "DenDv9473DimiQojN8WMc86QiBDXsKPMj7p9Mu9Xmmny"; // real testnet wallet that holds hedges (read-only)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const OVERLAY = `(() => {
  const mk = () => {
    if (document.getElementById("__ov") || !document.body) return;
    const ov = document.createElement("div"); ov.id = "__ov";
    ov.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647";
    ov.innerHTML = '<div id="__cap" style="position:absolute;left:50%;bottom:36px;transform:translateX(-50%);width:max-content;max-width:1500px;padding:15px 30px;border-radius:20px;background:rgba(18,16,22,.86);color:#fff;font:600 28px/1.38 var(--font-geist-sans),G,ui-sans-serif,system-ui;letter-spacing:-.01em;text-align:center;box-shadow:0 18px 50px -18px rgba(0,0,0,.6);opacity:0;transition:opacity .22s"></div>'
      + '<svg id="__cur" width="36" height="41" viewBox="0 0 24 28" style="position:absolute;left:0;top:0;filter:drop-shadow(0 3px 6px rgba(0,0,0,.35))"><path d="M5 2 L5 22 L10 17 L13.5 25 L17 23.5 L13.6 15.8 L20 15.5 Z" fill="#17161a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
      + '<div id="__rip" style="position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid rgba(242,85,44,.9);opacity:0"></div>';
    document.documentElement.appendChild(ov);
    const p = JSON.parse(sessionStorage.getItem("__curpos") || '{"x":1420,"y":680}'); window.__cx = p.x; window.__cy = p.y; place();
    const c = sessionStorage.getItem("__cap"); if (c) setCap(c);
  };
  function place() { const c = document.getElementById("__cur"); if (c) c.style.transform = "translate(" + (window.__cx - 6) + "px," + (window.__cy - 3) + "px)"; }
  function setCap(t) { const el = document.getElementById("__cap"); if (!el) return; if (!t) { el.style.opacity = 0; return; } el.textContent = t; el.style.opacity = 1; }
  window.__setCap = (t) => { sessionStorage.setItem("__cap", t || ""); setCap(t); };
  window.__setCursor = (x, y) => { window.__cx = x; window.__cy = y; place(); sessionStorage.setItem("__curpos", JSON.stringify({ x, y })); };
  window.__moveCursor = (x, y, ms) => new Promise((res) => { const x0 = window.__cx, y0 = window.__cy, t0 = performance.now();
    const e = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    function f(now) { const k = Math.min(1, (now - t0) / ms); window.__cx = x0 + (x - x0) * e(k); window.__cy = y0 + (y - y0) * e(k); place(); if (k < 1) requestAnimationFrame(f); else { sessionStorage.setItem("__curpos", JSON.stringify({ x, y })); res(); } }
    requestAnimationFrame(f); });
  window.__ripple = () => { const r = document.getElementById("__rip"); if (!r) return; r.style.left = window.__cx + "px"; r.style.top = window.__cy + "px";
    r.animate([{ transform: "scale(.4)", opacity: 1 }, { transform: "scale(1.7)", opacity: 0 }], { duration: 480, easing: "ease-out" }); };
  window.__smoothScroll = (y, ms) => new Promise((res) => { const y0 = window.scrollY, t0 = performance.now(); const e = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    function f(now) { const k = Math.min(1, (now - t0) / ms); window.scrollTo(0, y0 + (y - y0) * e(k)); if (k < 1) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
  const zoom = () => { if (document.body && document.body.style.zoom !== "1.2") document.body.style.zoom = "1.2"; };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { zoom(); mk(); }); else { zoom(); mk(); }
  setInterval(() => { zoom(); mk(); }, 200);
})();`;

const walletMock = (pk) => `(() => {
  const bytes = ${JSON.stringify(Array.from(bs58.decode(pk)))};
  const provider = { isPhantom: true, publicKey: null, isConnected: false,
    connect: async () => { provider.isConnected = true; provider.publicKey = { toBytes: () => Uint8Array.from(bytes), toBase58: () => "${pk}" }; return { publicKey: provider.publicKey }; },
    disconnect: async () => {}, on: () => {}, off: () => {}, removeListener: () => {}, removeAllListeners: () => {},
    signTransaction: async () => { throw new Error("User rejected the request"); }, signAllTransactions: async () => { throw new Error("rejected"); }, signMessage: async () => { throw new Error("rejected"); } };
  window.isPhantomInstalled = true; window.phantom = { solana: provider }; window.solana = provider;
  try { localStorage.setItem("walletName", JSON.stringify("Phantom")); } catch {}
})();`;

const ACTIVITY = fs.existsSync(`${S}/activity.json`) ? JSON.parse(fs.readFileSync(`${S}/activity.json`, "utf8")) : [];
const store = (positions, burnerEnabled, activity = []) => `(() => { try {
  if (!sessionStorage.getItem("__seeded")) {
    localStorage.setItem("prehedge-v1", JSON.stringify({ state: { positions: ${JSON.stringify(positions)}, activity: ${JSON.stringify(activity)}, settings: { coverageTarget: 0.5, slippageBps: 100, maxSpend: 100, stressMove: 0.15 }, burnerEnabled: ${burnerEnabled} }, version: 1 }));
    localStorage.setItem("prehedge-burner", "${BURNER}"); localStorage.removeItem("walletName"); sessionStorage.setItem("__seeded", "1");
  } } catch {} })();`;
const ENTRY = Number(process.env.ENTRY || 55.2);
const TARGET = process.env.TARGET || "SOL<=52.00 by 2026-12-06 08:00Z";
const SOL_LONG = [{ id: "demo-sol-long", asset: "SOL", side: "long", sizeUsd: 1500, entryPrice: ENTRY, leverage: 5, horizonDays: 7, source: "manual", createdAt: Date.now() }];

function helpers(page, log, T0) {
  const now = () => Date.now() / 1000 - T0;
  const box = async (loc) => { await loc.scrollIntoViewIfNeeded().catch(() => {}); const b = await loc.boundingBox(); if (!b) throw new Error("no box"); return b; };
  const h = {
    page,
    wait: (ms) => sleep(ms),
    async point(loc, ms = 650, dx = 0.5, dy = 0.5) { const b = await box(loc); await page.evaluate(([x, y, m]) => window.__moveCursor(x, y, m), [b.x + b.width * dx, b.y + b.height * dy, ms]); },
    async click(loc, ms = 650) { const b = await box(loc); const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.evaluate(([x, y, m]) => window.__moveCursor(x, y, m), [x, y, ms]); await sleep(110);
      await page.evaluate(() => window.__ripple()); log.push({ type: "click", t: now() }); await page.mouse.click(x, y); },
    async type(loc, text) { await h.click(loc); await page.keyboard.press("Control+A"); for (const ch of text) { await page.keyboard.type(ch); log.push({ type: "key", t: now() }); await sleep(85); } },
    async scrollTo(y, ms = 900) { await page.evaluate(([y, m]) => window.__smoothScroll(y, m), [y, ms]); },
    async scrollToEl(loc, offset = 120, ms = 900) { const y = await loc.evaluate((el, off) => el.getBoundingClientRect().top + window.scrollY - off, offset); await h.scrollTo(Math.max(0, y), ms); },
    async drag(loc, toDx, ms = 2600) { const b = await box(loc); const x0 = b.x + b.width * 0.5, y0 = b.y + b.height / 2;
      await page.evaluate(([x, y]) => window.__moveCursor(x, y, 600), [x0, y0]); await sleep(150);
      await page.mouse.move(x0, y0); await page.mouse.down(); log.push({ type: "click", t: now() });
      const n = Math.round(ms / 33); for (let i = 1; i <= n; i++) { const k = i / n; const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; const x = x0 + toDx * e; await page.mouse.move(x, y0); await page.evaluate(([x, y]) => window.__setCursor(x, y), [x, y0]); await sleep(33); }
      await page.mouse.up(); },
  };
  return h;
}

async function recordSegment(browser, name, cfg, steps) {
  const dir = `${S}/rec/${name}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
  await ctx.addInitScript(OVERLAY);
  // Recording stylesheet: backdrop blur off (7.5 -> ~40 fps capture), solid dialogs to compensate.
  await ctx.addInitScript((css) => { const add = () => { if (document.getElementById("__reccss") || !document.head) return; const st = document.createElement("style"); st.id = "__reccss"; st.textContent = css; document.head.appendChild(st); }; document.addEventListener("DOMContentLoaded", add); setInterval(add, 200); }, fs.readFileSync(`${S}/rec.css`, "utf8"));
  for (const s of cfg.init ?? []) await ctx.addInitScript(s);
  const page = await ctx.newPage(); page.setDefaultTimeout(4000);
  page.on("pageerror", (e) => console.log(`[${name}] pageerror`, e.message.slice(0, 140)));
  await page.goto(cfg.url, { waitUntil: "networkidle" }).catch(() => {});
  await sleep(cfg.settle ?? 3000);
  if (cfg.before) await cfg.before(page);
  const cdp = await ctx.newCDPSession(page); const frames = []; let n = 0;
  cdp.on("Page.screencastFrame", (f) => { const file = `${dir}/${String(n++).padStart(6, "0")}.jpg`; fs.writeFileSync(file, Buffer.from(f.data, "base64")); frames.push({ file, ts: f.metadata.timestamp }); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  await sleep(300);
  const T0 = Date.now() / 1000; const log = []; const h = helpers(page, log, T0);
  for (const st of steps) {
    const t = Date.now() / 1000 - T0;
    if (st.say) { log.push({ type: "vo", id: st.say, t }); await page.evaluate((c) => window.__setCap(c), CAP[st.say]).catch(() => {}); }
    const action = st.do ? st.do(h).catch((e) => console.log(`[${name}] step ${st.say} action error:`, e.message.slice(0, 160))) : Promise.resolve();
    await Promise.all([action, sleep(((st.say ? DUR[st.say] : 0) + (st.gap ?? 0.45)) * 1000), sleep((st.min ?? 0) * 1000)]);
  }
  await page.evaluate(() => window.__setCap("")).catch(() => {});
  await sleep(cfg.tail ?? 500);
  const T1 = Date.now() / 1000;
  await cdp.send("Page.stopScreencast").catch(() => {});
  await sleep(200);
  fs.writeFileSync(`${dir}/meta.json`, JSON.stringify({ name, T0, T1, frames, log }, null, 1));
  console.log(`[${name}] ${(T1 - T0).toFixed(1)}s, ${frames.length} frames, ${log.filter((e) => e.type === "click").length} clicks`);
  await ctx.close();
}

const SEGMENTS = [
  ["intro", { url: `file://${S}/cards/intro.html`, settle: 200, tail: 700 }, [{ say: "i1", min: 1.2 }]],
  ["landing", { url: `${MAIN}/`, settle: 3500 }, [
    { say: "l1", do: async (h) => { await h.point(h.page.locator("h1").first(), 900, 0.35, 0.7); } },
    { say: "l2", do: async (h) => { await h.scrollToEl(h.page.locator("#problem, section:has-text('Closing kills the upside')").first(), 90, 1400); await h.point(h.page.getByText("Closing kills the upside").first(), 800); await h.wait(500); const f = h.page.getByText(/identify risk/i).first(); if (await f.count()) { await h.scrollToEl(f, 380, 900); await h.point(f, 700); } } },
    { say: "l4", do: async (h) => { await h.scrollTo(0, 1100); await h.wait(200); await h.drag(h.page.locator('input[type="range"]').first(), -170, 3200); } },
  ]],
  ["trade", { url: `${MAIN}/app/trade`, settle: 6000 }, [
    { say: "t1", do: async (h) => { for (const a of ["SOL-PERP", "ETH-PERP", "BTC-PERP"]) { await h.point(h.page.locator(`button:has-text("${a}")`).first(), 750, 0.3, 0.5); await h.wait(550); } } },
    { say: "t2", do: async (h) => { await h.point(h.page.getByText("Jupiter oracle").first(), 700); await h.wait(600); await h.point(h.page.getByText(/^Borrow /).first(), 700); } },
    { say: "t3", do: async (h) => { await h.type(h.page.getByLabel("Collateral in USDC"), "50"); await h.click(h.page.getByRole("button", { name: "5x", exact: true })); await h.wait(500); await h.point(h.page.getByText("Liquidation price (est.)").first(), 800); await h.wait(500); await h.point(h.page.getByText("Open fee (0.06%)").first(), 600); } },
    { say: "t4", do: async (h) => { const c = h.page.locator(".recharts-wrapper").first(); await h.point(c, 800, 0.2, 0.6); await h.point(c, 1600, 0.85, 0.4); } },
    { say: "t5", do: async (h) => { await h.scrollToEl(h.page.getByText("Protect this trade").first(), 110, 1100); await h.point(h.page.getByText("Protect this trade").first(), 800); await h.wait(600); const r = h.page.getByRole("button", { name: "Review hedge" }); await h.point((await r.count()) ? r.first() : h.page.getByText(/No live hedge/).first(), 800); } },
    { say: "t6", do: async (h) => { await h.scrollToEl(h.page.getByText("Your positions").first(), 130, 1000); await h.point(h.page.getByText("Your positions").first(), 700); await h.wait(900); await h.scrollTo(0, 1200); await h.point(h.page.getByText(/One signature/).first(), 800); } },
  ]],
  ["markets_main", { url: `${MAIN}/app/markets`, settle: 5000 }, [
    { say: "m1", do: async (h) => { await h.point(h.page.getByText(/live price-threshold markets found/).first(), 900, 0.3, 0.5); await h.wait(1200); const e = h.page.getByText(/No markets match|No live/).first(); if (await e.count()) await h.point(e, 900); else await h.point(h.page.locator("tbody tr").first(), 900, 0.2, 0.5); } },
    { say: "m2", do: async (h) => { await h.wait(900); await h.click(h.page.getByRole("radio", { name: "Testnet" }).first(), 800); await h.wait(3500); } },
  ]],
  ["connect", { url: `${TEST}/app`, settle: 4000, init: [store([], false)] }, [
    { say: "c1", do: async (h) => { await h.click(h.page.getByRole("button", { name: /Connect wallet/ }).first(), 800); await h.wait(900); await h.click(h.page.getByText("Instant demo wallet").first(), 700); await h.wait(2500); await h.point(h.page.locator('header button:has-text("mUSDC")').first(), 700); }, min: 9 },
  ]],
  ["position", { url: `${TEST}/app/trade`, settle: 4500, init: [store([], true)] }, [
    { say: "p1", do: async (h) => { await h.click(h.page.getByRole("button", { name: /Add manual/ }).first(), 800); await h.wait(700);
        await h.type(h.page.locator('label:has-text("Position size") input').first(), "1500");
        await h.type(h.page.locator('label:has-text("Entry price") input').first(), String(ENTRY));
        await h.wait(300); await h.click(h.page.getByRole("button", { name: "Add position" }).last(), 700); } },
    { say: "p2", do: async (h) => { await h.point(h.page.getByText("Manual · self-declared").first(), 700); await h.wait(700); await h.click(h.page.locator('button[aria-label="Show stress scenarios"]').first(), 600); await h.wait(500); await h.point(h.page.getByText(/If SOL moves against/).first(), 800); } },
  ]],
  ["hedge", { url: `${TEST}/app/markets?asset=SOL`, settle: 6000, init: [store(SOL_LONG, true)] }, [
    { say: "h1", do: async (h) => { await h.scrollTo(260, 1100); await h.point(h.page.locator("tbody tr").nth(1), 800, 0.15, 0.5); await h.wait(400); await h.point(h.page.locator("tbody tr").nth(3), 800, 0.15, 0.5); } },
    { say: "h2", do: async (h) => { const t = h.page.getByText("On-chain terms", { exact: true }); if (await t.count()) { await h.point(t.first(), 800); await h.wait(1200); } await h.point(h.page.getByText("Parsed", { exact: true }).first(), 800); await h.wait(1000); } },
    { say: "h3", do: async (h) => { const row = h.page.locator("tbody tr", { hasText: TARGET }).first();
        const btn = (await row.count()) ? row.getByRole("button", { name: /^Hedge · / }).first() : h.page.getByRole("button", { name: /^Hedge · YES/ }).first();
        if (!(await row.count())) console.log("target market not found, using first YES hedge");
        await h.scrollToEl(btn, 430, 1300); await h.click(btn, 800); await h.wait(1700);
        const d = h.page.locator('[role="dialog"]'); await h.point(d.getByText("Live quote").first(), 700); await h.wait(500); await h.point(d.getByText(/Payout if it wins/).first(), 900); } },
    { say: "h4", do: async (h) => { const d = h.page.locator('[role="dialog"]'); await h.point(d.getByText("Resolution terms").first(), 900); await h.wait(700); const w = d.getByText(/^With your /).first(); if (await w.count()) await h.point(w, 900); } },
    { say: "h5", do: async (h) => { const d = h.page.locator('[role="dialog"]'); await h.click(d.locator('input[type="checkbox"]').last(), 900); await h.wait(600);
        await h.click(d.getByRole("button", { name: /^Buy (YES|NO) for/ }), 800);
        const t0 = Date.now(); await d.getByText(/^(Confirmed|Failed)$/).first().waitFor({ timeout: 90000 });
        console.log("buy finished in", ((Date.now() - t0) / 1000).toFixed(1), "s:", await d.getByText(/^(Confirmed|Failed)$/).first().innerText(), "|", (await d.locator("a[href*='/tx/']").first().getAttribute("href").catch(() => null))); } },
    { say: "h6", do: async (h) => { const d = h.page.locator('[role="dialog"]');
        await d.getByText(/Verified on-chain: spent/).first().evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" })); await h.wait(900);
        await h.point(d.getByText(/Verified on-chain: spent/).first(), 800, 0.3, 0.5); await h.wait(900); await h.point(d.getByText(/on Solscan/).first(), 800); await h.wait(900); await h.click(d.getByRole("button", { name: /Done/ }).first(), 700); } },
  ]],
  ["overview", { url: `${TEST}/app`, settle: 7000, init: [store(SOL_LONG, true, ACTIVITY)] }, [
    { say: "o1", do: async (h) => { for (const l of ["Perp exposure", "Net P&L (now)", "Modelled downside", "Coverage at stress"]) { await h.point(h.page.getByText(l, { exact: true }).first(), 650); await h.wait(650); } } },
    { say: "o2", do: async (h) => { const c = h.page.locator(".recharts-wrapper").first(); await h.point(c, 800, 0.15, 0.5); await h.point(c, 2000, 0.85, 0.5); } },
    { say: "o3", do: async (h) => { await h.click(h.page.getByRole("button", { name: "Hedge engine settings" }).first(), 900); await h.wait(1500); await h.point(h.page.getByText(/Coverage target/).first(), 700); await h.wait(1200); await h.page.keyboard.press("Escape"); } },
  ]],
  ["simulator", { url: `${TEST}/app/simulator`, settle: 7000, init: [store(SOL_LONG, true, ACTIVITY)] }, [
    { say: "s1", do: async (h) => { for (const p of ["Normal market", "Moderate correction", "Flash crash"]) { await h.click(h.page.getByRole("button", { name: new RegExp("^" + p) }).first(), 650); await h.wait(950); } } },
    { say: "s2", do: async (h) => { await h.click(h.page.locator(`button:has-text("Doesn't pay")`).first(), 800); await h.wait(600); await h.point(h.page.getByText("Combined P&L", { exact: true }).first(), 800); } },
  ]],
  ["protection", { url: `${TEST}/app/protection`, settle: 9000, init: [store(SOL_LONG, true, ACTIVITY)] }, [
    { say: "r1", do: async (h) => { await h.point(h.page.getByText("Max payout", { exact: true }).first(), 700); await h.wait(700); await h.point(h.page.locator("tbody tr").first(), 900, 0.2, 0.5); await h.wait(700); await h.point(h.page.getByText("Exposure vs. protection").first(), 900); } },
    { say: "r2", do: async (h) => { await h.click(h.page.getByRole("button", { name: /^Sell$/ }).first(), 800); await h.wait(2600); await h.click(h.page.locator('[role="dialog"] button:has-text("50%")').first(), 700); await h.wait(1300); await h.point(h.page.getByText(/You receive/).first(), 800); } },
  ]],
  ["outro", { url: `file://${S}/cards/outro.html`, settle: 200, tail: 1500 }, [{ say: "e1" }, { say: "e2", min: 1 }]],
];

(async () => {
  const browser = await chromium.launch();
  for (const [name, cfg, steps] of SEGMENTS) {
    if (ONLY && !ONLY.includes(name)) continue;
    await recordSegment(browser, name, cfg, steps);
  }
  await browser.close();
})();
