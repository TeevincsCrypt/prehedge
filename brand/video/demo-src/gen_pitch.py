"""Generates cards/pitch.html: the animated pitch that opens the demo video (light brand style)."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))

# ---- illustrative wick chart (labelled as illustrative on screen)
W, H = 1180, 440
pts = [(0, 300), (70, 284), (140, 292), (210, 262), (280, 270), (350, 240), (420, 250), (470, 226), (500, 236),
       (520, 395), (540, 238), (600, 214), (680, 222), (760, 186), (840, 196), (920, 150), (1000, 162), (1080, 112), (1160, 96)]
pre = [p for p in pts if p[0] <= 540]
post = [p for p in pts if p[0] >= 540]
d = lambda ps: "M" + " L".join(f"{x + 10},{y}" for x, y in ps)
LIQ_Y = 360
WICK = f'''<svg viewBox="0 0 {W} {H}" class="wick">
<line x1="0" x2="{W}" y1="{LIQ_Y}" y2="{LIQ_Y}" class="liq"/><text x="{W - 8}" y="{LIQ_Y - 10}" class="liqt" text-anchor="end">your liquidation price</text>
<path d="{d(pre)}" class="price" pathLength="1"/>
<path d="{d(post)}" class="ghost" pathLength="1"/>
<circle cx="530" cy="395" r="10" class="hit"/>
<text x="{1160}" y="80" class="ghostt" text-anchor="end">…the move you called</text>
</svg>'''

# ---- combined P&L chart (same formulas as src/lib/risk, the demo's position and hedge)
N, ENTRY, LEV, MMR, TOK, COST, K = 1500.0, 55.2, 5.0, 0.005, 56.142, 20.0, 52.0
coll = N / LEV
def perp(p):
    if p <= ENTRY * (1 - 1 / LEV + MMR): return -coll
    return max(N * (p / ENTRY - 1), -coll)
def comb(p): return perp(p) + (TOK if p <= K else 0) - COST
lo, hi, CW, CH = 40.0, 66.0, 1000, 420
ymin, ymax = -330.0, 260.0
X = lambda p: 70 + (p - lo) / (hi - lo) * (CW - 100)
Y = lambda v: 20 + (ymax - v) / (ymax - ymin) * (CH - 70)
ps = [lo + (hi - lo) * i / 520 for i in range(521)]
path = lambda f: "M" + " L".join(f"{X(p):.1f},{Y(f(p)):.1f}" for p in ps)
grid = "".join(f'<line x1="70" x2="{CW - 30}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" class="g{" z" if v == 0 else ""}"/><text x="60" y="{Y(v) + 5:.1f}" class="ax" text-anchor="end">{"+$" if v > 0 else ("−$" if v < 0 else "$")}{abs(int(v))}</text>' for v in (-300, -200, -100, 0, 100, 200))
xt = "".join(f'<text x="{X(p):.1f}" y="{CH - 22}" class="ax" text-anchor="middle">${int(p)}</text>' for p in (40, 45, 50, 55, 60, 65))
COMBO = f'''<svg viewBox="0 0 {CW} {CH}" class="combo">
<rect x="70" y="14" width="{X(K) - 70:.1f}" height="{CH - 84}" class="zone zl st" data-from="2"/>
<rect x="{X(ENTRY):.1f}" y="14" width="{CW - 30 - X(ENTRY):.1f}" height="{CH - 84}" class="zone zr st" data-from="2"/>
{grid}{xt}
<line x1="{X(K):.1f}" x2="{X(K):.1f}" y1="14" y2="{CH - 70}" class="kl"/><text x="{X(K) + 8:.1f}" y="36" class="klt">hedge pays below $52</text>
<path d="{path(perp)}" class="pl perp" pathLength="1"/>
<path d="{path(comb)}" class="pl comb" pathLength="1"/>
<text x="150" y="{Y(-90):.1f}" class="zt st" data-from="2">crash: the hedge cushions it</text>
<text x="{CW - 50}" y="{Y(-150):.1f}" class="zt zrt st" data-from="2" text-anchor="end">rally: upside kept, minus the premium</text>
</svg>'''

SC = {}
SC["wick"] = f'''<div class="hd"><div class="kick">The problem</div><h2>Right direction. <span class="red">Wrong wick.</span></h2></div>
<div class="panel wickp">{WICK}<div class="stamp">LIQUIDATED</div><div class="illu">illustrative</div></div>'''
SC["options"] = '''<div class="hd"><div class="kick">Today's options</div><h2>Three ways to manage tail risk. All bad.</h2></div>
<div class="opts">
  <div class="opt" style="--d:1.5s"><i>✕</i><b>Close early</b><span>Safe, but you give up the upside you were right about.</span></div>
  <div class="opt" style="--d:2.7s"><i>✕</i><b>Stop-loss</b><span>Fills at the worst price in a wick, then the market recovers without you.</span></div>
  <div class="opt" style="--d:5.2s"><i>✕</i><b>Hope</b><span>Not a risk strategy.</span></div>
</div>'''
SC["brand"] = '''<div class="center"><img src="logo.svg" class="logo"><h1>PRE-HEDGE</h1><p class="tag">Trade the upside. <em>Hedge</em> the downside.</p>
<div class="fourth"><i>✓</i><div><b>Option four: keep the trade, buy protection</b><span>a hedge that pays if the bad move happens</span></div></div></div>'''
SC["token"] = '''<div class="hd"><div class="kick">The hedge</div><h2>A prediction-market position, used as protection</h2></div>
<div class="tok">
  <div class="tcard"><small>Market</small><b>SOL below $52 by Friday?</b>
    <div class="sides"><div class="yes"><span>YES</span><strong>24¢</strong><em>protects your long</em></div><div class="no"><span>NO</span><strong>76¢</strong></div></div></div>
  <div class="arrow">→</div>
  <div class="pay"><div class="row"><span>You pay</span><b>$0.24</b></div><div class="row big"><span>Pays if SOL hits $52</span><b class="gain">$1.00</b></div><div class="row"><span>Pays if it doesn't</span><b>$0.00</b></div>
    <div class="note">Not insurance: it can expire worthless. Your maximum loss is what you paid.</div></div>
</div>
<div class="illu2">example prices</div>'''
SC["combo"] = f'''<div class="hd"><div class="kick">The engine</div><h2>Matched to your exact trade</h2></div>
<div class="cwrap"><div class="panel">{COMBO}<div class="legend"><span class="lp">your perp: $1,500 SOL long, 5x</span><span class="lc">perp + hedge (56 YES tokens, $20)</span></div></div>
<div class="facts"><div class="fact"><b>Finds</b><span>the live market that pays when your trade is hurt</span></div><div class="fact"><b>Sizes</b><span>with an exact on-chain quote</span></div><div class="fact"><b>Shows</b><span>your combined result before you sign</span></div></div></div>'''
SC["stack"] = '''<div class="hd"><div class="kick">Built on Solana</div><h2>Real trades, real hedges, verified on-chain</h2></div>
<div class="tiles st" data-from="1">
  <div class="tile"><img src="sol.svg"><b>Solana</b><span>fast, cheap settlement</span></div>
  <div class="tile"><div class="mono">PERP</div><b>Jupiter Perpetuals</b><span>SOL, ETH and BTC perps on mainnet</span></div>
  <div class="tile"><div class="mono">pm-AMM</div><b>PREDICT</b><span>prediction-market hedges, tradable any time</span></div>
  <div class="tile"><div class="mono ok">✓</div><b>Verified</b><span>positions and amounts read back from the chain</span></div>
</div>
<div class="two st" data-from="2">
  <div class="who"><small>For perp traders</small><b>Stay in the trade without betting the account.</b></div>
  <div class="who"><small>For prediction markets</small><b>Real, recurring demand: hedgers.</b></div>
</div>'''
SC["live"] = '''<div class="center"><img src="logo.svg" class="logo sm"><h1 class="lsl">Let's see it live</h1><p class="url">prehedge.vercel.app</p></div>'''

CSS = '''
@font-face { font-family: G; src: url(geist.woff2) format("woff2"); font-weight: 100 900; }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 1600px; height: 900px; overflow: hidden; font-family: G, sans-serif; color: #17161a; -webkit-font-smoothing: antialiased;
  background: radial-gradient(42% 60% at 92% -5%, rgba(255,128,88,.5), transparent 70%), radial-gradient(38% 55% at 2% 18%, rgba(255,190,140,.55), transparent 70%), radial-gradient(40% 70% at 70% 112%, rgba(150,128,255,.28), transparent 70%), #f3eee8; }
.scene { position: absolute; inset: 0; padding: 70px 90px 0; opacity: 0; transform: translateY(20px) scale(.985); transition: opacity .55s, transform .7s cubic-bezier(.2,.9,.2,1); }
.scene.active { opacity: 1; transform: none; }
.hd { margin-bottom: 34px; }
.kick { font-size: 18px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #f2552c; margin-bottom: 12px; }
h2 { font-size: 56px; font-weight: 750; letter-spacing: -.03em; line-height: 1.05; }
.red { color: #e5484d; }
.panel { position: relative; background: rgba(255,255,255,.72); border: 1px solid #fff; border-radius: 28px; box-shadow: 0 30px 70px -40px rgba(80,40,20,.45); padding: 26px; }
.st { opacity: 0; transition: opacity .6s, transform .6s; }
.st.on { opacity: 1; }
/* wick */
.wick { width: 100%; height: auto; display: block; }
.liq { stroke: #e5484d; stroke-width: 2.5; stroke-dasharray: 10 8; }
.liqt { font-size: 18px; font-weight: 600; fill: #e5484d; }
.price { fill: none; stroke: #17161a; stroke-width: 5; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
.ghost { fill: none; stroke: #2ea56b; stroke-width: 4; stroke-dasharray: 1; stroke-dashoffset: 1; opacity: .55; }
.ghostt { font-size: 22px; font-weight: 600; fill: #2ea56b; opacity: 0; }
.hit { fill: #e5484d; opacity: 0; }
.active .price { animation: draw 2.4s .3s cubic-bezier(.4,0,.6,1) forwards; }
.active .hit { animation: hit .5s 2.45s both; }
.active .ghost { animation: draw 2s 3.3s ease forwards; }
.active .ghostt { animation: fade .6s 4.8s forwards; }
.stamp { position: absolute; left: 41%; top: 54%; transform: translate(-50%,-50%) rotate(-8deg) scale(1.6); font-size: 58px; font-weight: 850; letter-spacing: .06em; color: #e5484d; border: 6px solid #e5484d; border-radius: 14px; padding: 4px 22px; opacity: 0; background: rgba(255,255,255,.85); }
.active .stamp { animation: stamp .45s 2.6s cubic-bezier(.2,1.4,.4,1) forwards; }
.illu, .illu2 { position: absolute; right: 22px; bottom: 16px; font-size: 14px; color: #9a948d; }
.illu2 { position: static !important; text-align: right; margin-top: 14px; }
/* options */
.opts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 26px; margin-top: 30px; }
.opt { background: rgba(255,255,255,.75); border: 1px solid #fff; border-radius: 26px; padding: 34px 32px; min-height: 300px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 30px 60px -40px rgba(80,40,20,.45); opacity: 0; }
.active .opt { animation: up .6s var(--d) cubic-bezier(.2,.9,.2,1) both; }
.opt i { font-style: normal; width: 64px; height: 64px; border-radius: 50%; background: rgba(229,72,77,.12); color: #e5484d; display: grid; place-items: center; font-size: 32px; font-weight: 800; }
.opt b { font-size: 36px; letter-spacing: -.02em; } .opt span { font-size: 24px; color: #5f5a54; line-height: 1.4; }
/* brand */
.center { height: 760px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.logo { width: 170px; filter: drop-shadow(0 22px 30px rgba(242,85,44,.4)); }
.logo.sm { width: 120px; }
.active .logo { animation: pop .9s cubic-bezier(.2,1.4,.4,1) both; }
h1 { margin-top: 18px; font-size: 104px; font-weight: 820; letter-spacing: -.045em; line-height: 1; }
.active h1 { animation: up .8s .25s cubic-bezier(.2,.9,.2,1) both; }
.tag { margin-top: 16px; font-size: 40px; font-weight: 600; letter-spacing: -.02em; } .tag em { font-style: normal; color: #f2552c; }
.active .tag { animation: up .8s .45s cubic-bezier(.2,.9,.2,1) both; }
.fourth { margin-top: 40px; display: flex; gap: 18px; align-items: center; text-align: left; background: #fff; border-radius: 22px; padding: 20px 28px; box-shadow: 0 0 0 2px rgba(46,165,107,.35), 0 30px 60px -30px rgba(46,165,107,.45); }
.active .fourth { animation: up .7s 2.2s cubic-bezier(.2,.9,.2,1) both; }
.fourth i { font-style: normal; width: 54px; height: 54px; border-radius: 50%; background: rgba(46,165,107,.14); color: #2ea56b; display: grid; place-items: center; font-size: 28px; font-weight: 800; flex: none; }
.fourth b { display: block; font-size: 28px; } .fourth span { font-size: 21px; color: #5f5a54; }
/* token */
.tok { display: flex; align-items: center; gap: 34px; margin-top: 20px; }
.tcard, .pay { background: rgba(255,255,255,.8); border: 1px solid #fff; border-radius: 28px; padding: 30px 34px; box-shadow: 0 30px 60px -40px rgba(80,40,20,.45); }
.tcard { width: 620px; } .tcard small { font-size: 18px; color: #8d877f; } .tcard > b { display: block; font-size: 38px; letter-spacing: -.02em; margin: 6px 0 22px; }
.sides { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.sides div { border-radius: 20px; padding: 18px 20px; border: 2px solid #ece6df; display: flex; flex-direction: column; gap: 4px; }
.sides span { font-size: 20px; font-weight: 700; color: #6b665f; } .sides strong { font-size: 52px; letter-spacing: -.03em; } .sides em { font-style: normal; font-size: 17px; color: #f2552c; font-weight: 600; }
.yes { border-color: #f2552c !important; background: #fff4ef; box-shadow: 0 0 0 4px rgba(242,85,44,.12); }
.arrow { font-size: 64px; color: #f2552c; font-weight: 700; }
.pay { flex: 1; display: flex; flex-direction: column; gap: 12px; }
.row { display: flex; justify-content: space-between; font-size: 26px; color: #5f5a54; padding-bottom: 10px; border-bottom: 1px solid #efe9e2; } .row b { color: #17161a; }
.row.big { font-size: 30px; } .row.big b { font-size: 46px; } .gain { color: #2ea56b !important; }
.note { font-size: 18px; color: #8d877f; margin-top: 6px; line-height: 1.45; }
.active .tcard { animation: up .6s .2s both; } .active .arrow { animation: up .5s 4.2s both; } .active .pay { animation: up .6s 4.5s both; }
/* combo */
.cwrap { display: grid; grid-template-columns: 1040px 1fr; gap: 26px; }
.combo { width: 100%; height: auto; display: block; }
.combo .g { stroke: rgba(0,0,0,.06); } .combo .z { stroke: rgba(0,0,0,.28); }
.combo .ax { font-size: 15px; fill: #8d877f; }
.kl { stroke: #2ea56b; stroke-width: 2; stroke-dasharray: 6 6; } .klt { font-size: 16px; font-weight: 600; fill: #2ea56b; }
.pl { fill: none; stroke-width: 4.5; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
.perp { stroke: #e5484d; } .comb { stroke: #f2552c; stroke-width: 5.5; }
.active .perp { animation: draw 1.8s .3s ease forwards; } .active .comb { animation: draw 1.8s 1.6s ease forwards; }
.zone { opacity: 0; } .zl.on { fill: rgba(46,165,107,.1); opacity: 1; } .zr.on { fill: rgba(242,85,44,.07); opacity: 1; }
.zt { font-size: 19px; font-weight: 700; fill: #2ea56b; } .zrt { fill: #c2471f; }
.legend { display: flex; gap: 26px; font-size: 18px; color: #5f5a54; padding: 6px 10px 0; }
.legend span::before { content: ""; display: inline-block; width: 22px; height: 4px; border-radius: 2px; margin-right: 10px; vertical-align: middle; }
.lp::before { background: #e5484d; } .lc::before { background: #f2552c; }
.facts { display: flex; flex-direction: column; gap: 16px; }
.fact { background: rgba(255,255,255,.75); border: 1px solid #fff; border-radius: 22px; padding: 22px 24px; display: flex; flex-direction: column; gap: 6px; opacity: 0; }
.fact b { font-size: 28px; color: #f2552c; } .fact span { font-size: 21px; color: #5f5a54; line-height: 1.35; }
.active .fact { animation: up .6s both; } .active .fact:nth-child(1) { animation-delay: 1.4s } .active .fact:nth-child(2) { animation-delay: 2.6s } .active .fact:nth-child(3) { animation-delay: 3.8s }
/* stack */
.tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; }
.tile { background: rgba(255,255,255,.8); border: 1px solid #fff; border-radius: 24px; padding: 28px 26px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 30px 60px -40px rgba(80,40,20,.45); }
.tile img { width: 54px; height: 54px; } .tile .mono { height: 54px; display: flex; align-items: center; font-size: 26px; font-weight: 800; color: #f2552c; letter-spacing: -.01em; } .tile .ok { color: #2ea56b; font-size: 40px; }
.tile b { font-size: 28px; letter-spacing: -.02em; } .tile span { font-size: 20px; color: #5f5a54; line-height: 1.35; }
.tiles.on .tile { animation: up .6s both; } .tiles.on .tile:nth-child(2) { animation-delay: .9s } .tiles.on .tile:nth-child(3) { animation-delay: 2.1s } .tiles.on .tile:nth-child(4) { animation-delay: 3.6s }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 24px; }
.who { background: #17161a; color: #fff; border-radius: 24px; padding: 26px 30px; display: flex; flex-direction: column; gap: 8px; }
.who small { font-size: 18px; color: #ff9b78; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; } .who b { font-size: 32px; letter-spacing: -.02em; line-height: 1.2; }
.two.on .who:nth-child(2) { animation: up .6s 2.2s both; }
/* live */
.lsl { font-size: 96px; } .url { margin-top: 20px; font-size: 40px; font-weight: 700; color: #f2552c; }
.active .url { animation: up .7s .5s both; }
@keyframes draw { to { stroke-dashoffset: 0; } }
@keyframes up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
@keyframes pop { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
@keyframes fade { to { opacity: 1; } }
@keyframes hit { 0% { opacity: 0; r: 4; } 50% { opacity: 1; r: 22; } 100% { opacity: 1; r: 10; } }
@keyframes stamp { to { opacity: 1; transform: translate(-50%,-50%) rotate(-8deg) scale(1); } }
'''
JS = '''window.go = (scene, step) => {
  document.querySelectorAll(".scene").forEach((s) => s.classList.toggle("active", s.id === "sc-" + scene));
  const sc = document.getElementById("sc-" + scene); if (!sc) return;
  sc.querySelectorAll(".st").forEach((el) => el.classList.toggle("on", step >= Number(el.dataset.from || 0)));
};
const q = new URLSearchParams(location.search); if (q.get("scene")) window.go(q.get("scene"), Number(q.get("step") || 1));'''
body = "".join(f'<section class="scene" id="sc-{k}">{v}</section>' for k, v in SC.items())
open(os.path.join(HERE, "cards", "pitch.html"), "w").write(f'<!doctype html><html><head><meta charset="utf-8"><title>PRE-HEDGE pitch</title><style>{CSS}</style></head><body>{body}<script>{JS}</script></body></html>')
print("ok")
