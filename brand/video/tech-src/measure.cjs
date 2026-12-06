const { chromium } = require("playwright");
const fs = require("fs");
const lines = JSON.parse(fs.readFileSync(process.argv[2] + "/script.json", "utf8")).deck;
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.goto("file://" + process.argv[2] + "/deck.html"); await p.waitForTimeout(400);
  for (const l of lines) {
    await p.evaluate(([a, s]) => window.go(a, s), [l.scene, l.step]); await p.waitForTimeout(700);
    const r = await p.evaluate((sc) => { const root = document.getElementById("sc-" + sc); let max = 0, who = "";
      root.querySelectorAll("*").forEach((el) => { const st = el.closest(".st"); if (st && !st.classList.contains("on")) return; const bb = el.getBoundingClientRect(); if (bb.height && bb.bottom > max) { max = bb.bottom; who = el.className || el.tagName; } });
      return [Math.round(max), String(who).slice(0, 40)]; }, l.scene);
    console.log(l.id, r[0], r[0] > 775 ? "OVER " + r[1] : "");
  }
  await b.close(); })();
