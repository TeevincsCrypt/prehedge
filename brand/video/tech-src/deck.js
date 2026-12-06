// Minimal TS/JSON highlighter + step engine for the technical deck.
(() => {
  const KW = new Set("export function const let var return if else new await async type interface for of in throw switch case default import from as class private readonly constructor while continue break typeof".split(" "));
  const LIT = new Set("null true false undefined".split(" "));
  const re = /(\/\/.*$|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d[\d_]*(?:\.\d+)?n?\b|\b[A-Za-z_$][\w$]*\b)/g;
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  document.querySelectorAll(".ln code").forEach((el) => {
    const src = el.textContent;
    let out = "", last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(src))) {
      out += esc(src.slice(last, m.index));
      const t = m[0];
      let cls = null;
      if (t.startsWith("//") || t.startsWith("/*")) cls = "c";
      else if (/^["'`]/.test(t)) cls = "s";
      else if (/^\d/.test(t)) cls = "n";
      else if (KW.has(t)) cls = "k";
      else if (LIT.has(t)) cls = "n";
      else if (src[m.index + t.length] === "(") cls = "f";
      else if (/^[A-Z]/.test(t)) cls = "t";
      out += cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t);
      last = m.index + t.length;
    }
    el.innerHTML = out + esc(src.slice(last));
  });

  window.go = (scene, step, frac) => {
    document.querySelectorAll(".scene").forEach((s) => s.classList.toggle("active", s.id === "sc-" + scene));
    const sc = document.getElementById("sc-" + scene);
    if (!sc) return;
    sc.dataset.step = step;
    sc.querySelectorAll(".st").forEach((el) => {
      let on;
      if (el.dataset.only) on = el.dataset.only.split(",").map(Number).includes(step);
      else on = step >= Number(el.dataset.from || 0);
      if (on && !el.classList.contains("on")) { void el.offsetWidth; }
      el.classList.toggle("on", on);
    });
    sc.querySelectorAll(".cb.hlmode").forEach((cb) => {
      let any = false;
      cb.querySelectorAll(".ln").forEach((ln) => {
        const h = (ln.dataset.hl || "").split(",").filter(Boolean).map(Number).includes(step);
        ln.classList.toggle("hl", h); any = any || h;
      });
      cb.classList.toggle("dim", any);
    });
    if (frac !== undefined) document.querySelector(".progress b").style.width = (frac * 100).toFixed(1) + "%";
  };
  const q = new URLSearchParams(location.search);
  if (q.get("scene")) window.go(q.get("scene"), Number(q.get("step") || 1));
})();
