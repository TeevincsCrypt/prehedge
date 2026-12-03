"use client";
import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Activity,
  BadgeCheck,
  Crosshair,
  Eye,
  Flame,
  Gauge as GaugeIcon,
  LineChart,
  Scale,
  ShieldCheck,
  Sparkles,
  Store,
  TimerReset,
  TrendingDown,
  Zap,
} from "lucide-react";
import { Logo } from "@/components/shell";
import { NetworkSwitch } from "@/components/network-switch";
import { IS_MAINNET, NETWORK_LABEL } from "@/lib/config";
import { AssetMark, Button, Panel, Pill } from "@/components/ui";
import { PayoffChart } from "@/components/payoff-chart";
import { useHedgeMarkets, useMarkets, usePrices } from "@/lib/hooks";
import { recommend } from "@/lib/risk/engine";
import { combinedAt, priceGrid, type HedgeLeg } from "@/lib/risk/hedge";
import type { PerpPosition } from "@/lib/risk/perp";
import { cn, pct, price, usd, ago } from "@/lib/format";

export default function Landing() {
  return (
    <div className="min-h-dvh">
      <Nav />
      <Hero />
      <LiveStrip />
      <Problem />
      <HowItWorks />
      <WhyPmAmm />
      <Assets />
      <RiskSection />
      <Cta />
      <Footer />
    </div>
  );
}

function Nav() {
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-5">
      <div className="glass mx-auto flex h-[62px] max-w-[1200px] items-center gap-6 rounded-[26px] pl-3 pr-2.5 sm:pl-4">
        <Logo />
        <nav className="ml-4 hidden items-center gap-1 text-[13.5px] font-medium text-ink-2 md:flex" aria-label="Primary">
          {[
            { href: "#how", label: "How it works" },
            { href: "#pmamm", label: "Why pm-AMM" },
            { href: "/app/markets", label: "Markets" },
            { href: "/app/simulator", label: "Simulator" },
            { href: "#risk", label: "Risk" },
          ].map((l) =>
            l.href.startsWith("#") ? (
              <a key={l.href} href={l.href} className="rounded-full px-3.5 py-2 hover:bg-white/60 hover:text-ink">{l.label}</a>
            ) : (
              <Link key={l.href} href={l.href} className="rounded-full px-3.5 py-2 hover:bg-white/60 hover:text-ink">{l.label}</Link>
            ),
          )}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <NetworkSwitch className="hidden sm:inline-flex" />
          <Link href="/app"><Button>Launch app <ArrowRight className="h-4 w-4" /></Button></Link>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* HERO with a live, interactive preview                              */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-brand/10 blur-3xl" />
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.02fr_1fr] lg:pt-20">
        <div>
          <Pill tone="brand" className="mb-5"><span className="ph-live-dot h-1.5 w-1.5 rounded-full bg-brand" /> Live on {NETWORK_LABEL} · PREDICT pm-AMM</Pill>
          <h1 className="text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] text-ink sm:text-[60px]">
            Trade the upside.
            <br />
            <span className="text-brand">Hedge</span> the downside.
          </h1>
          <p className="mt-5 max-w-[520px] text-[16.5px] leading-relaxed text-ink-2">
            PRE-HEDGE connects perpetual trading exposure with prediction markets, helping traders discover and purchase event-based protection without closing their positions.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href={IS_MAINNET ? "/app/trade" : "/app"}><Button size="lg">{IS_MAINNET ? "Trade & protect" : "Protect a position"} <ArrowRight className="h-4 w-4" /></Button></Link>
            <Link href="/app/markets"><Button size="lg" variant="secondary">Browse hedge markets</Button></Link>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-ink-3">
            <span className="flex items-center gap-1.5"><BadgeCheck className="h-4 w-4 text-gain" /> Real pm-AMM trades, signed by you</span>
            <span className="flex items-center gap-1.5"><Activity className="h-4 w-4 text-brand" /> Live prices read on-chain</span>
            <span className="flex items-center gap-1.5"><Zap className="h-4 w-4 text-violet" /> {IS_MAINNET ? "Real USDC, your own wallet" : "1-tap demo wallet"}</span>
          </div>
        </div>
        <HeroPreview />
      </div>
    </section>
  );
}

function HeroPreview() {
  const { prices } = usePrices();
  const { hedge } = useHedgeMarkets();
  const spot = prices.SOL?.price ?? null;
  const [move, setMove] = React.useState(-0.12);

  const position: PerpPosition | null = React.useMemo(
    () => (spot ? { id: "preview", asset: "SOL", side: "long", sizeUsd: 1000, entryPrice: spot, leverage: 5, horizonDays: 7, source: "manual", createdAt: 0 } : null),
    [spot],
  );
  const rec = React.useMemo(() => (position && spot ? recommend(position, hedge, { currentPrice: spot, maxSpend: 100 })[0] ?? null : null), [position, spot, hedge]);
  const leg: HedgeLeg | null = rec
    ? { marketPda: rec.market.pda, marketName: rec.market.name, side: rec.side, tokens: rec.tokens, cost: rec.cost, terms: { asset: "SOL", direction: rec.market.direction, strike: rec.market.strike, inclusive: rec.market.inclusive }, expiryTs: rec.market.endTs }
    : null;
  const legs = leg ? [leg] : [];
  const data = React.useMemo(() => {
    if (!position || !spot) return [];
    return priceGrid(spot, 0.3, 120, legs.map((l) => l.terms.strike)).map((px) => {
      const c = combinedAt([position], legs, px);
      return { price: px, unhedged: c.perp, hedged: c.combined };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, spot, leg?.marketPda, leg?.tokens]);
  const sim = spot ? spot * (1 + move) : null;
  const pt = position && sim ? combinedAt([position], legs, sim) : null;

  return (
    <div className="relative">
      <div className="glass-soft rounded-[32px] p-3 shadow-[0_40px_90px_-40px_rgba(90,40,20,0.45)]">
        <Panel className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AssetMark asset="SOL" size={30} />
              <div>
                <div className="text-[13px] font-semibold">SOL-PERP · LONG 5x · $1,000</div>
                <div className="text-[11.5px] text-ink-3">Entry at live Pyth price {price(spot, "SOL")}</div>
              </div>
            </div>
            <Pill tone="neutral">Preview</Pill>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <Mini k="SOL at expiry" v={price(sim, "SOL")} sub={pct(move, 0, true)} />
            <Mini k="Without hedge" v={usd(pt?.perp, { sign: true })} tone={pt && pt.perp < 0 ? "loss" : "gain"} />
            <Mini k="With PRE-HEDGE" v={leg ? usd(pt?.combined, { sign: true }) : "—"} tone={pt && pt.combined < 0 ? "loss" : "gain"} highlight />
          </div>

          <div className="-mx-2 mt-1">
            {data.length ? <PayoffChart data={data} asset="SOL" current={spot ?? undefined} marker={sim ?? undefined} liquidation={spot ? (spot * 0.8) / 0.995 : null} strikes={legs.map((l) => l.terms.strike)} height={210} showHedged={!!leg} /> : <div className="h-[210px] animate-pulse rounded-[12px] bg-panel-2" />}
          </div>
          <input type="range" min={-30} max={30} step={0.5} value={move * 100} onChange={(e) => setMove(Number(e.target.value) / 100)} className="ph-range mt-1 w-full" style={{ ["--fill" as string]: `${((move + 0.3) / 0.6) * 100}%` }} aria-label="Simulated SOL price move" />
          <div className="mt-3 rounded-[16px] bg-white/55 px-3 py-2.5 text-[12px] leading-relaxed text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
            {rec ? (
              <>
                <b className="text-ink">Live quote:</b> {usd(rec.cost)} buys {rec.tokens.toFixed(1)} {rec.side.toUpperCase()} on “{rec.market.name}”, paying {usd(rec.payout)} if it resolves {rec.side.toUpperCase()}.
              </>
            ) : spot ? (
              "Searching live pm-AMM markets for a SOL downside hedge…"
            ) : (
              "Loading Pyth price…"
            )}
          </div>
        </Panel>
      </div>
      <div className="glass absolute -bottom-5 -left-4 hidden rounded-[20px] px-4 py-3 sm:block">
        <div className="text-[11px] text-ink-3">Drag the slider</div>
        <div className="text-[13px] font-semibold">See protection kick in</div>
      </div>
    </div>
  );
}

function Mini({ k, v, sub, tone, highlight }: { k: string; v: string; sub?: string; tone?: "gain" | "loss"; highlight?: boolean }) {
  return (
    <div className={cn("rounded-[16px] px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]", highlight ? "bg-brand-50/85" : "bg-white/55")}>
      <div className="text-[10.5px] text-ink-3">{k}</div>
      <div className={cn("text-[15px] font-semibold num", tone === "gain" && "text-gain", tone === "loss" && "text-loss")}>{v}</div>
      {sub && <div className="text-[10.5px] text-ink-3 num">{sub}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function LiveStrip() {
  const { data } = useMarkets();
  const { hedge } = useHedgeMarkets();
  const { prices } = usePrices();
  const items = [
    { k: "pm-AMM markets on-chain", v: data ? data.totalMarkets.toLocaleString() : "…" },
    { k: "Live markets right now", v: data ? data.liveMarkets.toLocaleString() : "…" },
    { k: "Usable as price hedges", v: data ? hedge.length.toString() : "…" },
    { k: "SOL/USD (Pyth, on-chain)", v: price(prices.SOL?.price, "SOL"), sub: prices.SOL ? ago(prices.SOL.publishTime) : "" },
  ];
  return (
    <section className="mx-auto max-w-[1200px] px-4 sm:px-6">
      <Panel className="grid grid-cols-2 divide-line md:grid-cols-4 md:divide-x">
        {items.map((i) => (
          <div key={i.k} className="p-5">
            <div className="text-[26px] font-semibold tracking-[-0.02em] num">{i.v}</div>
            <div className="mt-0.5 text-[12px] text-ink-3">{i.k}{i.sub ? ` · ${i.sub}` : ""}</div>
          </div>
        ))}
      </Panel>
      <p className="mt-2 text-center text-[11.5px] text-ink-3">Read live from the PREDICT pm-AMM program and Pyth price accounts on Solana — not hard-coded.</p>
    </section>
  );
}

function SectionHead({ eyebrow, title, body, id }: { eyebrow: string; title: React.ReactNode; body?: string; id?: string }) {
  return (
    <div id={id} className="mx-auto max-w-[720px] scroll-mt-24 text-center">
      <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-brand">{eyebrow}</div>
      <h2 className="mt-3 text-[32px] font-semibold leading-tight tracking-[-0.03em] sm:text-[40px]">{title}</h2>
      {body && <p className="mt-3 text-[15.5px] leading-relaxed text-ink-2">{body}</p>}
    </div>
  );
}

function Problem() {
  const cards = [
    { icon: Flame, t: "Liquidation cascades", b: "A 10% wick liquidates a 10x position before your thesis plays out. The market never closes, and neither does your risk." },
    { icon: TrendingDown, t: "Flash crashes", b: "Stop-losses fill where liquidity is, not where you set them. Gaps through stops are exactly when you need protection most." },
    { icon: TimerReset, t: "Closing kills the upside", b: "Cutting size or hedging with an opposite perp removes the very exposure you wanted. You want conditional protection." },
  ];
  return (
    <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
      <SectionHead eyebrow="The problem" title={<>Perp traders carry tail risk <span className="text-brand">24/7</span></>} body="You can be right on direction and still be wiped out by the path. PRE-HEDGE turns prediction markets into a protection layer for that path." />
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <Panel key={c.t} className="p-6">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-loss-50 text-loss"><c.icon className="h-5 w-5" /></span>
            <h3 className="mt-4 text-[16px] font-semibold">{c.t}</h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{c.b}</p>
          </Panel>
        ))}
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { icon: LineChart, t: "Trade", b: IS_MAINNET ? "Open a SOL, ETH or BTC perp on Jupiter Perpetuals from PRE-HEDGE (or declare one you hold elsewhere). We read size, entry and liquidation from your on-chain position." : "Declare your perp: asset, side, size, entry, leverage. We compute notional, collateral and liquidation." },
    { icon: Crosshair, t: "Identify risk", b: "Deterministic downside at every price, capped at collateral after liquidation." },
    { icon: Store, t: "Find hedge", b: "The Smart Hedge Engine scans live pm-AMM markets that pay on your adverse move." },
    { icon: ShieldCheck, t: "Buy protection", b: "Exact on-chain quote, 2% fee and slippage shown. You approve and sign the pm-AMM swap." },
    { icon: Eye, t: "Monitor", b: "Combined perp + hedge P&L, live probabilities, resolution and one-click claims." },
  ];
  return (
    <section className="border-y border-white/60 bg-white/25 backdrop-blur-[2px]">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
        <SectionHead id="how" eyebrow="How it works" title="Trade → identify risk → hedge → monitor" />
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((s, i) => (
            <Panel key={s.t} className="relative p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-[11px] bg-brand-50 text-brand"><s.icon className="h-[18px] w-[18px]" /></span>
                <span className="text-[12px] font-semibold text-ink-3 num">0{i + 1}</span>
              </div>
              <h3 className="mt-4 text-[15px] font-semibold">{s.t}</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{s.b}</p>
            </Panel>
          ))}
        </div>
      </div>
    </section>
  );
}

function WhyPmAmm() {
  const points = [
    { icon: Scale, t: "Price = cost of protection", b: "pm-AMM prices YES/NO as a probability P = Φ((y−x)/L). A 12¢ YES on “SOL below $66” is literally a 12% premium for a $1 payout — readable by any trader." },
    { icon: TimerReset, t: "Liquidity that matches a hedge's lifetime", b: "Liquidity decays as L_eff = L₀·√(T−t), giving LPs uniform loss-vs-rebalancing so they keep quoting right up to expiry — when hedgers need them most." },
    { icon: Sparkles, t: "Tradable from t = 0, exit anytime", b: "Every market has a pool from creation. Hedgers can buy protection and sell it back before expiry; no order book to bootstrap." },
    { icon: GaugeIcon, t: "Exact, composable execution", b: "PRE-HEDGE reproduces the program's swap math (fee + accrual) for exact quotes and builds the official SDK swap instruction — no custom AMM." },
  ];
  return (
    <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
      <SectionHead id="pmamm" eyebrow="Why the PREDICT pm-AMM" title="The execution layer for event-based protection" body="Perpetual traders are exposed to market movements. PRE-HEDGE lets them keep their directional exposure while buying conditional protection. The pm-AMM provides the outcome-token liquidity and execution that make this possible." />
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {points.map((p) => (
          <Panel key={p.t} className="flex gap-4 p-6">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-violet-50 text-violet"><p.icon className="h-5 w-5" /></span>
            <div>
              <h3 className="text-[15.5px] font-semibold">{p.t}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{p.b}</p>
            </div>
          </Panel>
        ))}
      </div>
    </section>
  );
}

function Assets() {
  const { prices } = usePrices();
  const { hedge } = useHedgeMarkets();
  return (
    <section className="border-y border-white/60 bg-white/25 backdrop-blur-[2px]">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
        <SectionHead id="assets" eyebrow="Supported assets" title="SOL, BTC and ETH perps" body="Prices come from Pyth's on-chain push feeds. Staleness is shown, never hidden." />
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {(["SOL", "BTC", "ETH"] as const).map((a) => {
            const p = prices[a];
            const n = hedge.filter((m) => m.asset === a).length;
            return (
              <Panel key={a} className="p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3"><AssetMark asset={a} size={38} /><div><div className="text-[15px] font-semibold">{a}-PERP</div><div className="text-[12px] text-ink-3">Pyth {a}/USD</div></div></div>
                  {p?.stale ? <Pill tone="warn">stale {ago(p.publishTime)}</Pill> : p ? <Pill tone="gain" dot>{ago(p.publishTime)}</Pill> : null}
                </div>
                <div className="mt-5 text-[30px] font-semibold tracking-[-0.02em] num">{price(p?.price, a)}</div>
                <div className="mt-1 text-[12.5px] text-ink-3">{n} live hedge market{n === 1 ? "" : "s"} on the pm-AMM</div>
                <Link href={`/app/markets?asset=${a}`} className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-brand-600 hover:underline">View {a} hedges <ArrowRight className="h-3.5 w-3.5" /></Link>
              </Panel>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function RiskSection() {
  const items = [
    { t: "Not insurance", b: "An outcome token pays 1 USDC only if its side wins. If it doesn't, you lose the full premium. PRE-HEDGE shows the cost, payout and max loss before every trade." },
    { t: "Basis risk is explicit", b: "Different expiry, touch vs. close wording, resolver decisions and liquidity can make a hedge miss. The engine flags each one and the simulator lets you force a “doesn't pay” outcome." },
    { t: "Resolution follows the market's rules", b: "The pm-AMM itself has no oracle: each market's authority resolves it. When that authority is an oracle program that stores Pyth terms on-chain, PRE-HEDGE reads and shows them; PRE-HEDGE's own markets publish a Pyth rule; anything else is labelled as parsed from the title." },
    { t: "Verified vs. manual is always shown", b: "Perps opened on Jupiter are read from your position account and marked verified on-chain. Positions you type in yourself stay labelled manual and are never shown as verified." },
  ];
  return (
    <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
      <SectionHead id="risk" eyebrow="Risk, honestly" title="Protection with the fine print up front" />
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {items.map((i) => (
          <div key={i.t} className="glass rounded-[22px] p-6">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold"><span className="h-2 w-2 rounded-full bg-brand" />{i.t}</h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{i.b}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Cta() {
  return (
    <section className="mx-auto max-w-[1200px] px-4 pb-20 sm:px-6">
      <div className="glass-brand relative overflow-hidden rounded-[34px] px-6 py-14 text-center text-white sm:px-12">
        <div aria-hidden className="absolute -left-20 -top-24 h-72 w-72 rounded-full bg-white/10" />
        <div aria-hidden className="absolute -bottom-28 -right-10 h-80 w-80 rounded-full bg-white/10" />
        <h2 className="relative text-[32px] font-semibold tracking-[-0.03em] sm:text-[42px]">Keep the position. Add the protection.</h2>
        <p className="relative mx-auto mt-3 max-w-[560px] text-[15px] text-white/85">{IS_MAINNET ? "Connect Phantom or Solflare on Solana mainnet. Every trade is a real pm-AMM transaction in USDC that you review and sign." : "Connect Phantom or Solflare on devnet — or start instantly with a funded demo wallet. Every trade is a real pm-AMM transaction you sign."}</p>
        <div className="relative mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/app"><Button size="lg" variant="dark">Launch PRE-HEDGE <ArrowRight className="h-4 w-4" /></Button></Link>
          <Link href="/app/simulator"><Button size="lg" variant="ghost" className="border border-white/50 bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] backdrop-blur-md hover:bg-white/25 hover:text-white">Open the simulator</Button></Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-8 text-[12.5px] text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Logo />
        <p className="max-w-[640px]">
          Built for the Solana Perps &amp; Prediction Markets Hackathon.{" "}
          {IS_MAINNET ? "Runs on Solana mainnet with real USDC: only trade what you can afford to lose." : "Devnet build: test tokens (mUSDC) have no value."} Prediction-market
          positions can lose 100% of the premium. Unaudited hackathon software. Not financial advice.
        </p>
      </div>
    </footer>
  );
}
