// Records the PRE-HEDGE technical deck (one continuous segment) with captions, in step with the VO.
const { chromium } = require("playwright");
const fs = require("fs");
const S = process.argv[2];
const lines = JSON.parse(fs.readFileSync(`${S}/script.json`, "utf8")).deck;
const DUR = JSON.parse(fs.readFileSync(`${S}/vo/durations.json`, "utf8"));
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


(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(OVERLAY);
  await ctx.addInitScript(() => { const add = () => { if (document.getElementById("__t") || !document.head) return; const st = document.createElement("style"); st.id = "__t";
    st.textContent = "#__cur{display:none!important}#__cap{font:600 28px/1.38 G,system-ui,sans-serif!important;letter-spacing:-.01em;background:rgba(26,22,30,.94)!important;border:1px solid rgba(255,255,255,.14);bottom:30px!important}"; document.head.appendChild(st); };
    document.addEventListener("DOMContentLoaded", add); setInterval(add, 200); });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.goto(`file://${S}/deck.html`); await sleep(1500);
  const dir = `${S}/rec/deck`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(page); const frames = []; let n = 0;
  cdp.on("Page.screencastFrame", (f) => { const file = `${dir}/${String(n++).padStart(6, "0")}.jpg`; fs.writeFileSync(file, Buffer.from(f.data, "base64")); frames.push({ file, ts: f.metadata.timestamp }); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  await sleep(300);
  const T0 = Date.now() / 1000; const log = [];
  let prev = null;
  for (const [i, l] of lines.entries()) {
    const frac = (i + 1) / lines.length;
    if (l.scene !== prev) { await page.evaluate(([a, b, f]) => window.go(a, b, f), [l.scene, l.step, frac]); await page.evaluate(() => window.__setCap("")); log.push({ type: "scene", id: l.scene, t: Date.now() / 1000 - T0 }); await sleep(prev ? 900 : 1200); }
    else await page.evaluate(([a, b, f]) => window.go(a, b, f), [l.scene, l.step, frac]);
    prev = l.scene;
    log.push({ type: "vo", id: l.id, t: Date.now() / 1000 - T0 });
    await page.evaluate((c) => window.__setCap(c), l.cap);
    await sleep((DUR[l.id] + (l.gap ?? 0.5)) * 1000);
  }
  await page.evaluate(() => window.__setCap(""));
  await sleep(2500);
  const T1 = Date.now() / 1000;
  await cdp.send("Page.stopScreencast"); await sleep(200);
  fs.writeFileSync(`${dir}/meta.json`, JSON.stringify({ name: "deck", T0, T1, frames, log }, null, 1));
  console.log(`[deck] ${(T1 - T0).toFixed(1)}s, ${frames.length} frames`);
  await browser.close();
})();
