"""Generates deck.html: the animated slides for the PRE-HEDGE technical video.
Code panels quote the repository verbatim (with real line numbers)."""
import html, json, os, sys

REPO = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "deck.html")
HERE = os.path.dirname(os.path.abspath(__file__))
E = html.escape


def ex(path, marker, n, skip=0):
    lines = open(os.path.join(REPO, path)).read().split("\n")
    i = next(k for k, l in enumerate(lines) if marker in l) + skip
    return path, i + 1, lines[i:i + n]


def code(excerpt, hl=None, cls="", title=None, size=None):
    path, start, lines = excerpt
    hl = hl or {}
    rows = []
    for k, l in enumerate(lines):
        n = start + k
        steps = [s for s, (a, b) in hl.items() if a <= n <= b]
        rows.append(f'<div class="ln" data-hl="{",".join(map(str, steps))}"><i>{n}</i><code>{E(l) or " "}</code></div>')
    st = f' style="font-size:{size}px"' if size else ""
    return (f'<div class="code {cls}"{st}><div class="ch"><span class="dots"><b></b><b></b><b></b></span>{E(title or path)}</div>'
            f'<div class="cb{" hlmode" if hl else ""}">{"".join(rows)}</div></div>')


# ------------------------------------------------------------------ excerpts (verbatim)
idl = json.load(open(os.path.join(REPO, "src/lib/perps/jupiter-idl.json")))
inc = next(i for i in idl["instructions"] if i["name"] == "createIncreasePositionMarketRequest")
params = next(t for t in idl["types"] if t["name"] == "CreateIncreasePositionMarketRequestParams")
idl_text = ["{", f'  "source": "On-chain Anchor IDL of PERPHjGB…QJu",', f'  "name": "{inc["name"]}",', '  "accounts": [']
for a in inc["accounts"][:9]:
    idl_text.append(f'    {{ "name": "{a["name"]}", "isMut": {str(a["isMut"]).lower()}, "isSigner": {str(a["isSigner"]).lower()} }},')
idl_text += [f'    … {len(inc["accounts"]) - 9} more', "  ],", '  "args": [ CreateIncreasePositionMarketRequestParams {']
for f in params["type"]["fields"]:
    t = f["type"] if isinstance(f["type"], str) else json.dumps(f["type"]).replace('"', "")
    idl_text.append(f'    {f["name"]}: {t},')
idl_text += ["  } ]", "}"]
X_IDL = ("src/lib/perps/jupiter-idl.json", 1, idl_text)
X_BORSH = ex("src/lib/perps/borsh.ts", "// DataView (not Buffer)", 15)
X_PDA = ex("src/lib/perps/jupiter.ts", "export function positionPda(", 17)
X_KEEPER = ex("src/lib/perps/trade.ts", "export async function waitForKeeper(", 23)
X_DOVES = ex("src/lib/perps/jupiter.ts", "export function decodeDovesAg(", 10)
X_TRIP = ex("src/lib/markets/tripwire.ts", "  const dir = b[116];", 23)
X_QUOTE = ex("src/lib/pmamm/quote.ts", "export function quoteSwap(", 11)
X_VERIFY = ex("src/lib/pmamm/trade.ts", "export async function verifyDeltas(", 16)
X_PNL = ex("src/lib/risk/perp.ts", "export function rawPnl(", 4)
X_COMB = ex("src/lib/risk/hedge.ts", "  const perp = positions.reduce", 10)
X_SPONSOR = ex("src/lib/sponsor-policy.ts", "export function checkSponsorable(", 15)
X_RPC = ex("src/app/api/rpc/route.ts", "const ALLOWED = new Set([", 19)

# ------------------------------------------------------------------ engine chart (same formulas as src/lib/risk)
N, ENTRY, LEV, MMR = 1500.0, 55.2, 5.0, 0.005
TOK, COST, K = 56.142, 20.0, 52.0
coll = N / LEV
def perp(p):
    liq = ENTRY * (1 - 1 / LEV + MMR)
    if p <= liq: return -coll
    return max(N * (p / ENTRY - 1), -coll)
def comb(p): return perp(p) + (TOK if p <= K else 0) - COST
lo, hi, W, H = 40.0, 66.0, 760, 380
ymin, ymax = -330.0, 260.0
X = lambda p: 60 + (p - lo) / (hi - lo) * (W - 80)
Y = lambda v: 20 + (ymax - v) / (ymax - ymin) * (H - 60)
pts = [lo + (hi - lo) * i / 520 for i in range(521)]
path = lambda f: "M" + " L".join(f"{X(p):.1f},{Y(f(p)):.1f}" for p in pts)
grid = "".join(f'<line x1="60" x2="{W-20}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" class="g{" z" if v == 0 else ""}"/><text x="52" y="{Y(v)+4:.1f}" class="ax" text-anchor="end">{"+" if v > 0 else ""}{int(v)}</text>' for v in (-300, -200, -100, 0, 100, 200))
xt = "".join(f'<text x="{X(p):.1f}" y="{H-18}" class="ax" text-anchor="middle">${int(p)}</text>' for p in (40, 45, 50, 55, 60, 65))
CHART = f'''<svg viewBox="0 0 {W} {H}" class="chart">{grid}{xt}
<line x1="{X(K):.1f}" x2="{X(K):.1f}" y1="14" y2="{H-40}" class="kline st" data-from="2"/>
<text x="{X(K)+6:.1f}" y="30" class="klab st" data-from="2">hedge strike $52</text>
<line x1="{X(ENTRY):.1f}" x2="{X(ENTRY):.1f}" y1="14" y2="{H-40}" class="eline"/>
<text x="{X(ENTRY)+6:.1f}" y="{H-48}" class="elab">entry $55.20</text>
<path d="{path(perp)}" class="pl perp draw" pathLength="1"/>
<path d="{path(comb)}" class="pl comb draw st" pathLength="1" data-from="2"/>
</svg>'''

def addr(a): return f"{a[:4]}…{a[-4:]}"
TESTS = [l.strip() for l in open(os.path.join(HERE, "tests.txt"))]
pick = [t for t in TESTS if any(k in t for k in ("byte for byte", "Doves", "re-derives", "SDK reference", "accrual", "touch", "brief", "sponsor", "linear on notional", "liquidation price", "real titles", "net P&L", "rejects", "ranks"))][:14]
if len(pick) < 14: pick += [t for t in TESTS if t not in pick][: 14 - len(pick)]
term_lines = "".join(f'<div class="tl" style="animation-delay:{0.35 + i * 0.28:.2f}s"><span class="ok">✓</span> {E(t[2:].replace(" > ", " › "))}</div>' for i, t in enumerate(pick))
act = json.load(open(os.path.join(HERE, "../demo/activity.json")))[1]

SCENES = {}
SCENES["title"] = f'''
<div class="center">
  <img src="assets/logo.svg" class="biglogo st" data-from="0">
  <div class="kick st" data-from="0">Technical walkthrough</div>
  <h1 class="st" data-from="0">PRE-HEDGE</h1>
  <p class="lead st" data-from="0">Perps on Jupiter, hedges on the PREDICT pm-AMM, verified on Solana.</p>
  <div class="chips st" data-from="0"><span>Next.js 16</span><span>React 19</span><span>TypeScript</span><span>@solana/web3.js</span><span>Anchor IDL · Borsh</span><span>Vitest</span></div>
</div>'''

SCENES["arch"] = f'''
<header><div class="kick">01 · Architecture</div><h2>Three layers, one signer</h2></header>
<div class="arch">
  <div class="arrow st" data-only="2" style="left:458px;top:250px;width:524px"><span>signed transactions · account reads</span><i></i></div>
  <div class="arrow b st" data-from="3" style="left:452px;top:215px;width:56px"><i></i></div>
  <div class="arrow b st" data-from="3" style="left:932px;top:215px;width:56px"><i></i></div>
  <div class="col c1 st" data-from="1">
    <div class="colh"><span class="dot o"></span>Browser · Next.js 16 / React 19</div>
    <div class="card"><b>Pages</b><span>Overview · Trade · Markets · Simulator · Protection · Activity</span></div>
    <div class="card hot"><b>AppSigner</b><span>Phantom / Solflare via Wallet Adapter, or the devnet demo wallet. Exposes <code>signTransaction</code> only.</span></div>
    <div class="card"><b>src/lib</b><span><code>perps/</code> Jupiter client · <code>pmamm/</code> quotes + tx pipeline · <code>markets/</code> discovery + terms · <code>risk/</code> hedge engine</span></div>
  </div>
  <div class="col c2 st" data-from="3">
    <div class="colh"><span class="dot b"></span>Next.js server routes</div>
    <div class="card"><b>/api/rpc</b><span>JSON-RPC relay: 17 allow-listed methods, body + rate limits, key stays server-side</span></div>
    <div class="card"><b>/api/markets</b><span>getProgramAccounts index of the pm-AMM, terms + prices, 15 s cache</span></div>
    <div class="card"><b>/api/sponsor</b><span>devnet only: policy-checked fee co-signer</span></div>
    <div class="note">No user keys. Ever.</div>
  </div>
  <div class="col c3 st" data-from="2">
    <div class="colh"><span class="dot p"></span>Solana mainnet-beta / devnet</div>
    <div class="card"><b>Jupiter Perpetuals</b><span class="mono">PERPHjGB…QJu</span><span>market requests, keeper fills</span></div>
    <div class="card"><b>PREDICT pm-AMM</b><span class="mono">GV1F…N16y</span><span>swap · resolve · claim_winnings</span></div>
    <div class="card"><b>tripwire oracle program</b><span class="mono">2sH4…CeUS</span><span>on-chain Pyth terms + touch record</span></div>
    <div class="card"><b>Oracles</b><span>Jupiter Doves (what Jupiter executes at) · Pyth push feeds</span></div>
  </div>
</div>'''

SCENES["perps"] = f'''
<header><div class="kick">02 · Jupiter Perpetuals</div><h2>A client built from the on-chain IDL</h2></header>
<div class="split">
  <div class="stack">
    <div class="st" data-only="1">{code(X_IDL, title="src/lib/perps/jupiter-idl.json  (trimmed from the on-chain IDL)", size=13.2)}</div>
    <div class="st" data-only="2">{code(X_BORSH, size=15)}</div>
    <div class="st" data-only="3">{code(X_PDA, size=14.5)}</div>
    <div class="st" data-only="4">{code(X_KEEPER, size=13.5, hl={4: (54, 62)})}</div>
  </div>
  <div class="side">
    <div class="fact st" data-from="1"><b>No TypeScript SDK</b><span>Instruction layouts, account order and types come from the Anchor IDL stored on-chain.</span></div>
    <div class="fact st" data-from="2"><b>Borsh codec · DataView</b><span>u64 / u128 / i64 decode to <code>bigint</code>. No precision loss, no Buffer polyfill gaps.</span></div>
    <div class="fact st" data-from="3"><b>PDAs</b><span><code>["position", owner, pool, custody, collateralCustody, side]</code><br><code>["position_request", position, counter, 1|2]</code></span><em>✓ rebuilds a real mainnet request byte for byte</em></div>
    <div class="flow st" data-from="4">
      <div class="fs"><b>1</b>sign request</div><div class="fa"></div>
      <div class="fs"><b>2</b>keeper fills at oracle price <small>~1 s</small></div><div class="fa"></div>
      <div class="fs"><b>3</b>position read on-chain</div>
    </div>
  </div>
</div>'''

doves_bytes = [("disc", 0, 8, "g"), ("…", 8, 136, "g"), ("feed id", 136, 168, "o"), ("price u64", 168, 176, "b"), ("expo i8", 176, 177, "p"), ("publish_time i64", 177, 185, "b")]
def bytebar(segs, total):
    out = []
    for name, a, b, c in segs:
        w = max(5.5, (b - a) / total * 100)
        out.append(f'<div class="seg {c}" style="flex:{w}"><b>{E(name)}</b><i>{a}{"–" + str(b) if b - a > 1 else ""}</i></div>')
    return f'<div class="bytes">{"".join(out)}</div>'

SCENES["oracle"] = f'''
<header><div class="kick">03 · Prices</div><h2>Oracle accounts, decoded from raw bytes</h2></header>
<div class="col1">
  <div class="lbl">Jupiter Doves Ag price account (185 bytes)</div>
  {bytebar([(n, a, b, c) for n, a, b, c in doves_bytes], 185)}
  <div class="split2">
    {code(X_DOVES, size=15.5)}
    <div class="side">
      <div class="fact"><b>Validated, not trusted</b><span>Discriminator and feed id must match before a price is used.</span></div>
      <div class="fact"><b>Freshest source wins</b><span>Doves updates every second; Pyth push feeds can lag for BTC / ETH. Each price is labelled with its source and age.</span></div>
    </div>
  </div>
</div>'''

trip_segs = [("TWWIRE01", 0, 8, "g"), ("market", 8, 40, "g"), ("oracle", 40, 72, "g"), ("feed id", 72, 104, "o"), ("strike i64", 104, 112, "b"), ("expo", 112, 116, "p"), ("dir", 116, 117, "p"), ("created / end", 120, 136, "g"), ("touch price", 136, 144, "r"), ("touch ts", 144, 152, "r")]
SCENES["markets"] = f'''
<header><div class="kick">04 · PREDICT pm-AMM markets</div><h2>Discovery, terms and trust</h2></header>
<div class="mk">
  <div class="pipe st" data-from="1">
    <div class="pp"><small>RPC</small><b>getProgramAccounts</b><span>every pm-AMM market account</span></div><div class="fa"></div>
    <div class="pp"><small>filter</small><b>price-threshold markets</b><span>asset · direction · strike · expiry</span></div><div class="fa"></div>
    <div class="pp"><small>price</small><b>live YES / NO + pool depth</b><span>from reserves, not a feed</span></div>
  </div>
  <div class="tiers st" data-from="2">
    <div class="tier t1"><b>On-chain terms</b><span>tripwire account: Pyth feed, strike, direction, cross-checked against the market</span><em>most trusted</em></div>
    <div class="tier t2"><b>Pyth rule</b><span>PRE-HEDGE markets with a published settlement rule and an auditable resolver</span></div>
    <div class="tier t3"><b>Parsed</b><span>terms read from the title; resolved by the creator; flagged as basis risk</span><em>least trusted</em></div>
  </div>
  <div class="st trip" data-from="3">
    <div class="lbl">tripwire account (160 bytes): the touch record lives at 136 and 144</div>
    {bytebar(trip_segs, 160)}
  </div>
</div>'''

SCENES["quote"] = f'''
<header><div class="kick">05 · Exact quotes</div><h2>The pm-AMM maths, ported and tested</h2></header>
<div class="split">
  <div>
    <div class="eq st" data-from="1">
      <div><span class="v">price</span> = Φ( (y − x) / L<sub>eff</sub> )</div>
      <div><span class="v">L<sub>eff</sub></span> = L<sub>0</sub> · √(T − t)</div>
      <div class="small">2% fee on the USDC leg · YES↔NO free · <code>minOutput</code> from slippage</div>
    </div>
    <div class="st" data-from="1">{code(X_QUOTE, size=14.5, hl={1: (125, 129)})}</div>
  </div>
  <div class="side">
    <div class="term st" data-from="2"><div class="th">$ vitest src/lib/pmamm/quote.test.ts</div>
      {"".join(f'<div class="tl" style="animation-delay:{0.3 + i * 0.35:.2f}s"><span class="ok">✓</span> {E(t.split(" > ", 1)[1].replace(" > ", " › "))}</div>' for i, t in enumerate([t for t in TESTS if "quote.test" in t][:7]))}
    </div>
  </div>
</div>'''

stages = ["build", "simulate", "size CU + priority fee", "sign (user wallet)", "send", "confirm: poll + re-broadcast", "verify token deltas"]
SCENES["pipeline"] = f'''
<header><div class="kick">06 · Transactions</div><h2>One pipeline for every trade</h2></header>
<div class="pl-wrap">
  <div class="stages st" data-from="1">{"".join(f'<div class="sg" style="animation-delay:{0.25 + i * 0.55:.2f}s"><b>{i + 1}</b>{E(s)}</div>' for i, s in enumerate(stages))}</div>
  <div class="stack">
  <div class="st notes" data-only="1">
    <div class="fact"><b>Simulate first</b><span>Anchor errors are mapped to plain messages. A failed simulation sends nothing.</span></div>
    <div class="fact"><b>Mainnet</b><span>Compute limit = simulated units + 20%, plus a small priority fee.</span></div>
    <div class="fact"><b>HTTP-only confirm</b><span>Works through the relay: poll status, re-send the same signed bytes until the blockhash expires.</span></div>
  </div>
  <div class="split st" data-from="2">
    {code(X_VERIFY, size=14.5, hl={2: (196, 199)})}
    <div class="shot"><img src="assets/dialog.jpg"><div class="tag">Real devnet buy · verified from token balances</div></div>
  </div>
  </div>
</div>'''

flags = ["strike gap vs spot", "touch vs close", "third-party resolver", "expiry before horizon", "expiry after horizon", "thin liquidity", "under-sized", "liquidated before trigger", "stale price"]
SCENES["engine"] = f'''
<header><div class="kick">07 · Smart Hedge Engine</div><h2>Deterministic risk maths</h2></header>
<div class="split eng">
  <div class="chartbox">{CHART}
    <div class="legend"><span class="lp">perp (5x long, $1,500)</span><span class="lc st" data-from="2">perp + 56 YES tokens − $20 premium</span></div>
  </div>
  <div class="side">
    <div class="st" data-from="1">{code(X_PNL, size=14.5)}</div>
    <div class="st" data-from="2">{code(X_COMB, size=14)}</div>
    <div class="flags st" data-from="3">{"".join(f'<span style="animation-delay:{0.2 + i * 0.18:.2f}s">{E(f)}</span>' for i, f in enumerate(flags))}</div>
  </div>
</div>'''

SCENES["safety"] = f'''
<header><div class="kick">08 · Safety</div><h2>Honest by design, keys stay with the user</h2></header>
<div class="split">
  <div class="checks">
    <div class="ck st" data-from="1"><b>Mainnet = on-chain only</b><span>Manual or example positions are disabled; Jupiter positions are read from their accounts and marked verified.</span></div>
    <div class="ck st" data-from="1"><b>Labels never lie</b><span>Manual stays "Manual". Parsed terms are flagged. Touched markets become "awaiting resolution".</span></div>
    <div class="ck st" data-from="1"><b>Not insurance</b><span>Every buy needs an explicit acknowledgement; the max loss is shown before signing.</span></div>
    <div class="ck st" data-from="2"><b>No secrets client-side</b><span>RPC keys and the devnet sponsor key live in server env vars; the browser only ever calls <code>signTransaction</code>.</span></div>
  </div>
  <div class="stack">
    <div class="st" data-only="1">{code(X_RPC, size=13.5)}</div>
    <div class="st" data-only="2">{code(X_SPONSOR, size=12.5)}</div>
  </div>
</div>'''

SCENES["proof"] = f'''
<header><div class="kick">09 · Proof</div><h2>Tested, and running on-chain</h2></header>
<div class="split">
  <div class="term big st" data-from="1"><div class="th">$ npm test</div>{term_lines}
    <div class="tl sum" style="animation-delay:{0.4 + len(pick) * 0.28:.2f}s"> Test Files <span class="ok">9 passed</span> (9)<br>      Tests <span class="ok">69 passed</span> (69)</div>
  </div>
  <div class="tx st" data-from="2">
    <div class="txh"><span class="dot g"></span>Transaction · Solana devnet · confirmed</div>
    <div class="kv"><i>signature</i><b class="mono">{act["signature"][:22]}…{act["signature"][-10:]}</b></div>
    <div class="kv"><i>slot</i><b class="mono">{act["verified"]["slot"]:,}</b></div>
    <div class="kv"><i>program</i><b>PREDICT pm-AMM · swap (mUSDC → YES)</b></div>
    <div class="kv"><i>market</i><b>{E(act["marketName"])}</b></div>
    <div class="kv"><i>wallet Δ mUSDC</i><b class="neg mono">{act["verified"]["collateralDelta"]:+.6f}</b></div>
    <div class="kv"><i>wallet Δ YES</i><b class="pos mono">{act["verified"]["outcomeDelta"]:+.6f}</b></div>
    <div class="txf">Read back from <code>preTokenBalances</code> / <code>postTokenBalances</code>, exactly as the app does.</div>
  </div>
</div>'''

SCENES["close"] = '''
<div class="center">
  <img src="assets/logo.svg" class="biglogo">
  <h1>PRE-HEDGE</h1>
  <p class="lead">Trade the upside. <em>Hedge</em> the downside.</p>
  <div class="links">
    <div><small>Live (mainnet)</small><b>prehedge.vercel.app</b></div>
    <div><small>Testnet</small><b>prehedge-testnet.vercel.app</b></div>
    <div><small>Code (MIT)</small><b>github.com/teevincscrypt/prehedge</b></div>
  </div>
  <div class="disc">Hedges are prediction-market positions, not insurance. Unaudited hackathon software. Voice: Kokoro TTS (Apache 2.0). Music: original.</div>
</div>'''

CSS = open(os.path.join(HERE, "deck.css")).read()
JS = open(os.path.join(HERE, "deck.js")).read()
body = "".join(f'<section class="scene" id="sc-{k}" data-step="0">{v}</section>' for k, v in SCENES.items())
open(OUT, "w").write(f'''<!doctype html><html><head><meta charset="utf-8"><title>PRE-HEDGE technical</title><style>{CSS}</style></head>
<body><div class="bg"></div><div class="progress"><b></b></div>{body}<script>{JS}</script></body></html>''')
print("ok", OUT, len(SCENES), "scenes;", len(pick), "test lines")
