"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CandlestickChart, CheckCircle2, ExternalLink, Loader2, ShieldCheck, TrendingDown, TrendingUp, XCircle } from "lucide-react";
import { AppShell } from "@/components/shell";
import { AssetMark, Button, Dialog, Empty, Hint, Input, Notice, Panel, PanelHeader, Pill, Segmented, Skeleton, Td, Th } from "@/components/ui";
import { PayoffChart, ChartLegend } from "@/components/payoff-chart";
import { RecCard } from "@/components/recommendation";
import { TradeDialog } from "@/components/trade-dialog";
import { useSigner } from "@/components/providers";
import { explorerAccount, explorerTx, IS_MAINNET } from "@/lib/config";
import { useBalances, useHedgeMarkets } from "@/lib/hooks";
import { useAppStore, useHydrated } from "@/lib/store";
import { cn, num, pct, price, usd } from "@/lib/format";
import { friendlyError, verifyDeltas } from "@/lib/pmamm/trade";
import { usePerpMarkets, useLivePerpPositions, type LivePerpPosition } from "@/lib/perps/hooks";
import { MAX_UI_LEVERAGE, MIN_COLLATERAL_USD, PERP_ASSETS, borrowRateAnnual, quoteOpen, utilization, type PerpSide } from "@/lib/perps/jupiter";
import { closePerp, openPerp, type PerpStage } from "@/lib/perps/trade";
import { recommend, type Recommendation } from "@/lib/risk/engine";
import { combinedAt, priceGrid, type HedgeLeg, type OutcomeSide } from "@/lib/risk/hedge";
import { perpPnl, type PerpPosition } from "@/lib/risk/perp";
import type { Asset } from "@/lib/markets/parse";

type Stage = PerpStage | "idle" | "done" | "error";
const STAGE_LABEL: Record<Stage, string> = {
  idle: "",
  building: "Building request…",
  simulating: "Simulating on Solana…",
  signing: "Approve in your wallet…",
  sending: "Submitting…",
  confirming: "Waiting for confirmation…",
  verifying: "Verifying…",
  keeper: "Request on-chain. Waiting for a Jupiter keeper to fill it…",
  done: "Done",
  error: "Failed",
};
const SLIPPAGE = [
  { value: "30", label: "0.3%" },
  { value: "50", label: "0.5%" },
  { value: "100", label: "1%" },
  { value: "200", label: "2%" },
];
const LEV_PRESETS = [2, 3, 5, 10, 20];

function recToLeg(rec: Recommendation): HedgeLeg {
  return {
    marketPda: rec.market.pda,
    marketName: rec.market.name,
    side: rec.side,
    tokens: rec.tokens,
    cost: rec.cost,
    terms: { asset: rec.market.asset, direction: rec.market.direction, strike: rec.market.strike, inclusive: rec.market.inclusive },
    expiryTs: rec.market.endTs,
  };
}

export default function TradePage() {
  return (
    <React.Suspense fallback={null}>
      <TradeInner />
    </React.Suspense>
  );
}

function TradeInner() {
  const sp = useSearchParams();
  const hydrated = useHydrated();
  const { connection } = useConnection();
  const { signer } = useSigner();
  const qc = useQueryClient();
  const upsert = useAppStore((s) => s.upsertActivity);
  const settings = useAppStore((s) => s.settings);
  const bal = useBalances(signer?.publicKey);
  const markets = usePerpMarkets();
  const { live, rows } = useLivePerpPositions(signer?.publicKey);
  const { hedge } = useHedgeMarkets();

  const initial = (sp.get("asset") ?? "SOL").toUpperCase() as Asset;
  const [asset, setAsset] = React.useState<Asset>(PERP_ASSETS.includes(initial) ? initial : "SOL");
  const [side, setSide] = React.useState<PerpSide>(sp.get("side") === "short" ? "short" : "long");
  const [amount, setAmount] = React.useState("25");
  const [lev, setLev] = React.useState(3);
  const [slip, setSlip] = React.useState("50");
  const [ack, setAck] = React.useState(false);
  const [stage, setStage] = React.useState<Stage>("idle");
  const [err, setErr] = React.useState<string | null>(null);
  const [sig, setSig] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{ outcome: "executed" | "refunded" | "pending"; keeperSignature?: string; fill?: number } | null>(null);
  const [closing, setClosing] = React.useState<LivePerpPosition | null>(null);
  const [trade, setTrade] = React.useState<{ market: Recommendation["market"]; side: OutcomeSide; cost: number } | null>(null);
  const busy = !["idle", "done", "error"].includes(stage);

  const m = markets.data;
  const mark = m?.prices[asset];
  const px = mark?.price ?? null;
  const collateral = Number(amount);
  const quote = React.useMemo(() => {
    if (!m || !px || !(collateral > 0)) return null;
    return quoteOpen({ asset, side, collateralUsdc: collateral, leverage: lev, price: px, slippageBps: Number(slip), assetCustody: m.custodies[asset], usdcCustody: m.custodies.USDC, poolFees: m.poolFees });
  }, [m, px, collateral, asset, side, lev, slip]);
  const usdcBal = bal.data?.usdc ?? null;
  const insufficient = usdcBal !== null && collateral > usdcBal;
  const solLow = bal.data ? bal.data.sol < 0.01 : false;

  // Prospective position → hedge recommendation and payoff preview
  const preview = React.useMemo<PerpPosition | null>(() => {
    if (!quote || !px) return null;
    return { id: "preview", asset, side, sizeUsd: quote.sizeUsd, entryPrice: px, leverage: quote.effectiveLeverage, liquidationPrice: quote.liquidationPrice ?? undefined, source: "jupiter", createdAt: Date.now() };
  }, [quote, px, asset, side]);
  const recs = React.useMemo(() => {
    if (!preview || !px) return [];
    return recommend(preview, hedge, { currentPrice: px, coverageTarget: settings.coverageTarget, maxSpend: settings.maxSpend, stressMove: settings.stressMove }).slice(0, 2);
  }, [preview, px, hedge, settings]);
  const chart = React.useMemo(() => {
    if (!preview || !px) return null;
    const leg = recs[0] ? recToLeg(recs[0]) : null;
    const strikes = leg ? [leg.terms.strike] : [];
    const data = priceGrid(px, Math.min(0.5, Math.max(0.12, 1.6 / lev)), 120, strikes).map((p) => ({
      price: p,
      unhedged: perpPnl(preview, p),
      hedged: leg ? combinedAt([preview], [leg], p).combined : perpPnl(preview, p),
    }));
    return { data, strikes, leg };
  }, [preview, px, recs, lev]);

  async function submitOpen() {
    if (!signer || !quote || !px) return;
    setErr(null); setSig(null); setResult(null);
    const marketName = `${asset}-PERP ${side} ${num(lev, 1)}x · Jupiter`;
    let signature: string | null = null;
    try {
      const r = await openPerp({
        connection, signer, asset, side, collateralUsdc: collateral, sizeUsd: quote.sizeUsd, priceLimit: quote.priceLimit, minSwapOutRaw: quote.minSwapOutRaw,
        onStage: (s, extra) => {
          setStage(s);
          if (extra?.signature) {
            signature = extra.signature;
            setSig(extra.signature);
            upsert({ signature: extra.signature, kind: "perp-open", wallet: signer.publicKey.toBase58(), marketName, status: "submitted", quoted: { amountIn: collateral, out: quote.sizeUsd, fee: quote.openFee + quote.swapFee }, perp: { asset, side, sizeUsd: quote.sizeUsd, collateralUsd: collateral, outcome: "pending" }, createdAt: Date.now() });
          }
        },
      });
      const fill = r.status === "executed" ? r.position?.entryPrice : undefined;
      setResult({ outcome: r.status, keeperSignature: r.keeperSignature, fill });
      const d = await verifyDeltas(connection, r.signature, signer.publicKey).catch(() => null);
      upsert({ signature: r.signature, kind: "perp-open", wallet: signer.publicKey.toBase58(), marketName, status: "confirmed", quoted: { amountIn: collateral, out: quote.sizeUsd, fee: quote.openFee + quote.swapFee }, verified: d ?? undefined, perp: { asset, side, sizeUsd: quote.sizeUsd, collateralUsd: collateral, outcome: r.status, keeperSignature: r.keeperSignature, fillPrice: fill }, createdAt: Date.now() });
      setStage("done");
      setAck(false);
    } catch (e) {
      const msg = friendlyError(e);
      setErr(msg);
      setStage("error");
      if (signature) upsert({ signature, kind: "perp-open", wallet: signer.publicKey.toBase58(), marketName, status: "failed", error: msg, perp: { asset, side, sizeUsd: quote.sizeUsd, collateralUsd: collateral, outcome: "pending" }, createdAt: Date.now() });
    } finally {
      qc.invalidateQueries({ queryKey: ["jup-positions"] });
      qc.invalidateQueries({ queryKey: ["balances"] });
    }
  }

  if (!IS_MAINNET) {
    return (
      <AppShell title="Trade perps" subtitle="Jupiter Perpetuals">
        <Notice tone="neutral">Perps trading uses Jupiter Perpetuals, which runs only on Solana mainnet. This deployment is on devnet, so use the Exposure page to enter positions manually.</Notice>
      </AppShell>
    );
  }

  const ac = m?.custodies[asset];
  const borrowCustody = m ? (side === "long" ? m.custodies[asset] : m.custodies.USDC) : null;
  const fillPct = ((lev - 1.1) / (MAX_UI_LEVERAGE - 1.1)) * 100;

  return (
    <AppShell
      title="Trade perps"
      subtitle="Jupiter Perpetuals on Solana mainnet · USDC in, USDC out · filled by Jupiter keepers at the oracle price"
    >
      {/* Markets */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {PERP_ASSETS.map((a) => {
          const p = m?.prices[a];
          const c = m?.custodies[a];
          const active = a === asset;
          return (
            <button key={a} onClick={() => setAsset(a)} className={cn("glass flex items-center gap-3 rounded-[22px] p-4 text-left transition", active ? "ring-2 ring-brand/70" : "hover:bg-white/70")} aria-pressed={active}>
              <AssetMark asset={a} size={36} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-ink">{a}-PERP {active && <Pill tone="brand">Selected</Pill>}</div>
                <div className="text-[12px] text-ink-3">{c ? `Borrow ${pct(borrowRateAnnual(c) / (365 * 24), 4)}/h · util ${pct(utilization(c), 0)}` : "Loading…"}</div>
              </div>
              <div className="text-right">
                <div className="text-[17px] font-semibold text-ink num">{p ? price(p.price, a) : <Skeleton className="h-5 w-20" />}</div>
                <div className="text-[11px] text-ink-3">Jupiter oracle</div>
              </div>
            </button>
          );
        })}
      </div>
      {markets.error && <Notice tone="loss" className="mt-3">Could not read Jupiter Perps markets: {(markets.error as Error).message}</Notice>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          <Panel>
            <PanelHeader
              title={`${asset}-PERP ${side} preview`}
              subtitle={quote ? `${usd(quote.sizeUsd)} position at ${num(lev, 1)}x · P&L at different ${asset} prices, with and without the suggested protection` : "Enter an amount to preview the position"}
              right={recs[0] ? <Pill tone="gain">With protection</Pill> : undefined}
            />
            <div className="px-3 pb-4 pt-2">
              {chart ? (
                <>
                  <PayoffChart data={chart.data} asset={asset} current={px ?? undefined} liquidation={quote?.liquidationPrice} strikes={chart.strikes} height={290} showHedged={!!chart.leg} />
                  <div className="px-2"><ChartLegend showHedged={!!chart.leg} /></div>
                </>
              ) : (
                <Skeleton className="h-[290px]" />
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Protect this trade" subtitle="Smart Hedge Engine · exact pm-AMM quotes for the position on the right" right={<Link href={`/app/markets?asset=${asset}`} className="text-[12px] text-ink-3 hover:text-ink">All {asset} markets</Link>} />
            <div className="grid gap-3 p-4 md:grid-cols-2">
              {!preview ? (
                <Skeleton className="h-40 md:col-span-2" />
              ) : recs.length === 0 ? (
                <div className="md:col-span-2">
                  <Empty icon={ShieldCheck} title="No live hedge for this position" body={`No live pm-AMM market pays when ${asset} moves against a ${side}. You can still open the perp; check Markets later or lower the size.`} />
                </div>
              ) : (
                recs.map((rec) => <RecCard key={rec.market.pda} rec={rec} position={preview} compact onHedge={() => setTrade({ market: rec.market, side: rec.side, cost: rec.cost })} />)
              )}
            </div>
          </Panel>

          <PositionsPanel live={live} loading={rows.isLoading} connected={!!signer} onClose={setClosing} />
        </div>

        {/* Order ticket */}
        <Panel className="order-first h-fit lg:order-none lg:sticky lg:top-24">
          <PanelHeader title="Open a position" subtitle="One signature. Funds go to Jupiter's request escrow until a keeper fills or refunds it." />
          <div className="space-y-4 p-5">
            <Segmented
              className="grid w-full grid-cols-2"
              value={side}
              onChange={(v) => setSide(v)}
              options={[
                { value: "long", label: <span className="flex items-center justify-center gap-1.5"><TrendingUp className="h-4 w-4" /> Long</span>, tone: "gain" },
                { value: "short", label: <span className="flex items-center justify-center gap-1.5"><TrendingDown className="h-4 w-4" /> Short</span>, tone: "loss" },
              ]}
            />

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px]">
                <span className="font-medium text-ink-2">Collateral</span>
                <span className="text-ink-3">Balance {usdcBal === null ? "—" : `${num(usdcBal)} USDC`}{usdcBal ? <button className="ml-1.5 text-brand-600 hover:underline" onClick={() => setAmount(String(Math.floor(usdcBal * 100) / 100))}>Max</button> : null}</span>
              </div>
              <Input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" suffix="USDC" aria-label="Collateral in USDC" />
              <div className="mt-2 flex gap-1.5">
                {[10, 25, 50, 100].map((v) => (
                  <button key={v} onClick={() => setAmount(String(v))} className="glass-soft rounded-full px-2.5 py-1 text-[12px] text-ink-2 hover:bg-white/70">${v}</button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px]"><span className="font-medium text-ink-2">Leverage</span><span className="text-[15px] font-semibold text-ink num">{num(lev, 1)}x</span></div>
              <input type="range" min={1.1} max={MAX_UI_LEVERAGE} step={0.1} value={lev} onChange={(e) => setLev(Number(e.target.value))} className="ph-range w-full" style={{ ["--fill" as string]: `${fillPct}%` }} aria-label="Leverage" />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LEV_PRESETS.map((v) => (
                  <button key={v} onClick={() => setLev(v)} className={cn("rounded-full px-2.5 py-1 text-[12px]", lev === v ? "glass-brand" : "glass-soft text-ink-2 hover:bg-white/70")}>{v}x</button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-[12px] font-medium text-ink-2">Max slippage <Hint text="Worst acceptable execution price vs. the current Jupiter oracle price. If the price moves further before a keeper fills the request, it is refunded instead." /></span>
              <Segmented size="sm" value={slip} onChange={setSlip} options={SLIPPAGE} />
            </div>

            <div className="space-y-1.5 rounded-[16px] bg-panel-2 p-3.5 text-[12.5px]">
              <Row k="Position size" v={quote ? usd(quote.sizeUsd) : "—"} strong />
              <Row k="Entry (Jupiter oracle)" v={px ? price(px, asset) : "—"} />
              <Row k={side === "long" ? "Max fill price" : "Min fill price"} v={quote ? price(quote.priceLimit, asset) : "—"} />
              <Row k="Liquidation price (est.)" v={quote?.liquidationPrice ? price(quote.liquidationPrice, asset) : "—"} tone="loss" hint="Where leverage reaches Jupiter's 500x maximum, before borrow fees accrue. Jupiter's own number may differ slightly." />
              <Row k="Open fee (0.06%)" v={quote ? usd(quote.openFee) : "—"} />
              {side === "long" && <Row k="USDC → asset swap fee" v={quote ? `≥ ${usd(quote.swapFee)}` : "—"} hint="Longs are collateralised in the asset: the keeper swaps your USDC inside the JLP pool. Base fee shown; a small dynamic pool fee may apply." />}
              <Row k="Borrow fee" v={borrowCustody ? `${pct(borrowRateAnnual(borrowCustody) / (365 * 24), 4)} / hour` : "—"} />
              <Row k="Available liquidity" v={quote ? usd(quote.availableUsd, { compact: true }) : "—"} />
            </div>

            {quote?.problems.map((p) => <Notice key={p} tone="warn" icon={AlertTriangle}>{p}</Notice>)}
            {insufficient && <Notice tone="warn" icon={AlertTriangle}>Not enough USDC in this wallet.</Notice>}
            {signer && solLow && <Notice tone="warn" icon={AlertTriangle}>Keep about 0.01 SOL for network fees and the temporary request account (refunded when the keeper closes it).</Notice>}

            <label className="flex cursor-pointer gap-2.5 rounded-[12px] bg-panel-2 p-3 text-[12px] leading-relaxed text-ink-2">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 accent-[var(--brand)]" disabled={busy} />
              <span>I understand this opens a leveraged position on Jupiter Perpetuals with real USDC. I can lose all of my collateral, and borrow fees accrue while it is open.</span>
            </label>

            {stage !== "idle" && (
              <div className={cn("rounded-[14px] border p-3 text-[12.5px]", stage === "error" ? "border-loss/30 bg-loss-50" : stage === "done" ? (result?.outcome === "executed" ? "border-gain/30 bg-gain-50" : "border-warn/30 bg-warn-50") : "border-line")}>
                <div className="flex items-center gap-2 font-medium">
                  {stage === "done" ? (result?.outcome === "executed" ? <CheckCircle2 className="h-4 w-4 text-gain" /> : <AlertTriangle className="h-4 w-4 text-warn" />) : stage === "error" ? <XCircle className="h-4 w-4 text-loss" /> : <Loader2 className="h-4 w-4 animate-spin text-brand" />}
                  {stage === "done"
                    ? result?.outcome === "executed"
                      ? `Filled${result.fill ? ` at ${price(result.fill, asset)} (average entry)` : ""}`
                      : result?.outcome === "refunded"
                        ? "Not filled: the keeper refunded the request (price limit or liquidity)."
                        : "Still waiting for a keeper. Check Positions in a moment."
                    : STAGE_LABEL[stage]}
                </div>
                {err && <div className="mt-1 text-loss">{err}</div>}
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  {sig && <a href={explorerTx(sig)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">Request tx <ExternalLink className="h-3 w-3" /></a>}
                  {result?.keeperSignature && <a href={explorerTx(result.keeperSignature)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">Keeper fill tx <ExternalLink className="h-3 w-3" /></a>}
                </div>
                {stage === "done" && result?.outcome === "executed" && recs[0] && (
                  <Button size="sm" className="mt-2" onClick={() => setTrade({ market: recs[0].market, side: recs[0].side, cost: recs[0].cost })}><ShieldCheck className="h-3.5 w-3.5" /> Protect it now</Button>
                )}
              </div>
            )}

            {!signer ? (
              <Notice tone="brand">Connect Phantom or Solflare (Mainnet) to trade.</Notice>
            ) : (
              <Button
                className="w-full"
                size="lg"
                variant={side === "long" ? "primary" : "dark"}
                onClick={submitOpen}
                loading={busy}
                disabled={!hydrated || !quote || !ack || busy || insufficient || (quote?.problems.length ?? 1) > 0 || !(collateral >= MIN_COLLATERAL_USD)}
              >
                {busy ? STAGE_LABEL[stage].replace(/…$/, "") : `Open ${side} ${asset} · ${quote ? usd(quote.sizeUsd, { decimals: 0 }) : "—"}`}
              </Button>
            )}
            <p className="text-center text-[11px] text-ink-3">Executed by Jupiter Perpetuals (program PERPHj…QJu). PRE-HEDGE never holds your funds.</p>
          </div>
        </Panel>
      </div>

      <TradeDialog open={!!trade} onOpenChange={(o) => !o && setTrade(null)} market={trade?.market ?? null} defaultSide={trade?.side} defaultAmount={trade?.cost} />
      <CloseDialog position={closing} onOpenChange={(o) => !o && setClosing(null)} />
    </AppShell>
  );
}

function Row({ k, v, strong, tone, hint }: { k: string; v: string; strong?: boolean; tone?: "loss"; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-1 text-ink-3">{k}{hint && <Hint text={hint} />}</span>
      <span className={cn("num", strong && "font-semibold text-ink", tone === "loss" && "text-loss")}>{v}</span>
    </div>
  );
}

function PositionsPanel({ live, loading, connected, onClose }: { live: LivePerpPosition[]; loading: boolean; connected: boolean; onClose: (p: LivePerpPosition) => void }) {
  return (
    <Panel className="overflow-hidden">
      <PanelHeader title="Your Jupiter positions" subtitle="Read from your position accounts on-chain · marks from Jupiter's oracle · refreshed every few seconds" />
      {!connected ? (
        <Empty icon={CandlestickChart} title="Connect a wallet" body="Your open Jupiter Perps positions appear here, verified on-chain." />
      ) : loading ? (
        <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
      ) : live.length === 0 ? (
        <Empty icon={CandlestickChart} title="No open positions" body="Positions you open here (or on jup.ag with the same wallet) show up automatically." />
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <thead className="border-y border-line bg-panel-2/60">
              <tr><Th>Market</Th><Th>Side</Th><Th className="text-right">Size</Th><Th className="text-right">Collateral</Th><Th className="text-right">Entry / mark</Th><Th className="text-right">P&amp;L <Hint text="Unrealised P&L at Jupiter's oracle price, minus the borrow fee accrued so far. The close fee is charged when you close." /></Th><Th className="text-right">Liq. price</Th><Th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {live.map((p) => {
                const pnlAfter = p.view ? p.view.pnl - p.view.borrowFee : null;
                return (
                  <tr key={p.address}>
                    <Td>
                      <div className="flex items-center gap-2">
                        <AssetMark asset={p.asset} size={26} />
                        <div>
                          <div className="font-medium text-ink">{p.asset}-PERP</div>
                          <a href={explorerAccount(p.address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-gain hover:underline"><CheckCircle2 className="h-3 w-3" /> Verified on-chain</a>
                        </div>
                      </div>
                    </Td>
                    <Td><Pill tone={p.side === "long" ? "gain" : "loss"}>{p.side.toUpperCase()} {p.view && Number.isFinite(p.view.leverage) ? `${num(p.view.leverage, 1)}x` : ""}</Pill></Td>
                    <Td className="text-right num">{usd(p.position.sizeUsd)}</Td>
                    <Td className="text-right num">{usd(p.position.collateralUsd)}{p.collateral === "USDT" && p.side === "short" ? <span className="ml-1 text-[10px] text-ink-3">USDT</span> : null}</Td>
                    <Td className="text-right num">{price(p.position.entryPrice, p.asset)}<div className="text-[11px] text-ink-3">{p.mark ? price(p.mark, p.asset) : "—"}</div></Td>
                    <Td className={cn("text-right num font-medium", pnlAfter === null ? "" : pnlAfter < 0 ? "text-loss" : "text-gain")}>
                      {pnlAfter === null ? "—" : usd(pnlAfter, { sign: true })}
                      {p.view && <div className="text-[11px] font-normal text-ink-3" title={`Borrow fee accrued ${usd(p.view.borrowFee)} (included) · close fee ${usd(p.view.closeFee)} (charged on close)`}>fees {usd(p.view.borrowFee + p.view.closeFee)}</div>}
                    </Td>
                    <Td className="text-right num text-loss">{p.view?.liquidationPrice ? price(p.view.liquidationPrice, p.asset) : "—"}</Td>
                    <Td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Link href={`/app/markets?asset=${p.asset}`} title={`Find protection for this ${p.asset} ${p.side}`}><Button size="sm" variant="secondary" aria-label="Protect"><ShieldCheck className="h-3.5 w-3.5" /></Button></Link>
                        <Button size="sm" variant="ghost" onClick={() => onClose(p)}>Close</Button>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function CloseDialog({ position, onOpenChange }: { position: LivePerpPosition | null; onOpenChange: (o: boolean) => void }) {
  const { connection } = useConnection();
  const { signer } = useSigner();
  const qc = useQueryClient();
  const upsert = useAppStore((s) => s.upsertActivity);
  const [slip, setSlip] = React.useState("50");
  const [stage, setStage] = React.useState<Stage>("idle");
  const [err, setErr] = React.useState<string | null>(null);
  const [res, setRes] = React.useState<{ outcome: string; keeperSignature?: string; received?: number } | null>(null);
  const [sig, setSig] = React.useState<string | null>(null);
  const busy = !["idle", "done", "error"].includes(stage);
  React.useEffect(() => {
    if (position) { setStage("idle"); setErr(null); setRes(null); setSig(null); }
  }, [position]);
  if (!position) return null;
  const p = position;
  const limit = p.mark ? (p.side === "long" ? p.mark * (1 - Number(slip) / 1e4) : p.mark * (1 + Number(slip) / 1e4)) : null;

  async function submit() {
    if (!signer || !limit) return;
    setErr(null);
    const marketName = `${p.asset}-PERP ${p.side} close · Jupiter`;
    try {
      const r = await closePerp({
        connection, signer, position: new PublicKey(p.address), asset: p.asset, side: p.side, collateral: p.collateral, priceLimit: limit,
        onStage: (s, extra) => { setStage(s); if (extra?.signature) setSig(extra.signature); },
      });
      const d = r.keeperSignature ? await verifyDeltas(connection, r.keeperSignature, signer.publicKey).catch(() => null) : null;
      setRes({ outcome: r.status, keeperSignature: r.keeperSignature, received: d?.collateralDelta });
      upsert({ signature: r.signature, kind: "perp-close", wallet: signer.publicKey.toBase58(), marketName, status: "confirmed", verified: d ?? undefined, perp: { asset: p.asset, side: p.side, sizeUsd: p.position.sizeUsd, collateralUsd: p.position.collateralUsd, outcome: r.status, keeperSignature: r.keeperSignature }, createdAt: Date.now() });
      setStage("done");
    } catch (e) {
      setErr(friendlyError(e));
      setStage("error");
    } finally {
      qc.invalidateQueries({ queryKey: ["jup-positions"] });
      qc.invalidateQueries({ queryKey: ["balances"] });
    }
  }

  return (
    <Dialog open={!!position} onOpenChange={(o) => !busy && onOpenChange(o)} title={`Close ${p.asset}-PERP ${p.side}`} description="Closes the entire position. Proceeds are paid to your wallet in USDC by Jupiter's keeper.">
      <div className="space-y-3">
        <div className="space-y-1.5 rounded-[16px] bg-panel-2 p-3.5 text-[12.5px]">
          <Row k="Size" v={usd(p.position.sizeUsd)} />
          <Row k="Mark (Jupiter oracle)" v={p.mark ? price(p.mark, p.asset) : "—"} />
          <Row k="P&L" v={p.view ? usd(p.view.pnl, { sign: true }) : "—"} />
          <Row k="Borrow + close fees" v={p.view ? usd(-(p.view.borrowFee + p.view.closeFee)) : "—"} />
          <Row k="Estimated to receive" v={p.view ? usd(Math.max(0, p.view.netValue)) : "—"} strong hint="Collateral + P&L − fees at the current mark. The keeper pays the exact amount; a long's collateral is swapped back to USDC at the oracle price." />
          <Row k={p.side === "long" ? "Min fill price" : "Max fill price"} v={limit ? price(limit, p.asset) : "—"} />
        </div>
        <div className="flex items-center justify-between"><span className="text-[12px] text-ink-2">Max slippage</span><Segmented size="sm" value={slip} onChange={setSlip} options={SLIPPAGE} /></div>
        {stage !== "idle" && (
          <div className={cn("rounded-[14px] border p-3 text-[12.5px]", stage === "error" ? "border-loss/30 bg-loss-50" : stage === "done" ? "border-gain/30 bg-gain-50" : "border-line")}>
            <div className="flex items-center gap-2 font-medium">
              {stage === "done" ? <CheckCircle2 className="h-4 w-4 text-gain" /> : stage === "error" ? <XCircle className="h-4 w-4 text-loss" /> : <Loader2 className="h-4 w-4 animate-spin text-brand" />}
              {stage === "done" ? (res?.outcome === "executed" ? `Closed${res.received !== undefined ? ` · received ${usd(res.received)} (verified)` : ""}` : res?.outcome === "refunded" ? "Not filled (price limit). Position still open." : "Waiting for keeper…") : STAGE_LABEL[stage]}
            </div>
            {err && <div className="mt-1 text-loss">{err}</div>}
            <div className="mt-1 flex gap-3">
              {sig && <a href={explorerTx(sig)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">Request tx <ExternalLink className="h-3 w-3" /></a>}
              {res?.keeperSignature && <a href={explorerTx(res.keeperSignature)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">Keeper tx <ExternalLink className="h-3 w-3" /></a>}
            </div>
          </div>
        )}
        {stage === "done" ? (
          <Button className="w-full" variant="secondary" onClick={() => onOpenChange(false)}>Done</Button>
        ) : (
          <Button className="w-full" size="lg" variant="dark" onClick={submit} loading={busy} disabled={!signer || !limit || busy}>
            {busy ? STAGE_LABEL[stage].replace(/…$/, "") : "Close position"}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
