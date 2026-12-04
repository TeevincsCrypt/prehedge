"use client";
import * as React from "react";
import { PublicKey } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import { useQueryClient } from "@tanstack/react-query";
import { i80f48ToNumber } from "@pm-amm/sdk/math";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { Button, Dialog, Field, Hint, Input, Notice, Pill, Segmented } from "@/components/ui";
import { cn, num, pct, price, timeLeft, usd, utcDate, shortAddr } from "@/lib/format";
import { useSigner } from "@/components/providers";
import { useBalances, usePrices } from "@/lib/hooks";
import { useAppStore, useManualPositions } from "@/lib/store";
import { useLivePerpPositions } from "@/lib/perps/hooks";
import { COLLATERAL_SYMBOL, DEFAULT_SLIPPAGE_BPS, IS_MAINNET, MAX_SLIPPAGE_BPS, explorerAccount, explorerTx } from "@/lib/config";
import { TermsPill } from "@/components/common";
import { marketState, minOutput, quoteSwap, type MarketSnapshot, type SwapQuote } from "@/lib/pmamm/quote";
import { executeSwap, fetchFreshMarket, friendlyError, outcomeMintFor, verifyDeltas, type TxStage } from "@/lib/pmamm/trade";
import type { HedgeMarket } from "@/lib/risk/engine";
import { protectiveSide, sidePays, type OutcomeSide } from "@/lib/risk/hedge";
import { perpPnl } from "@/lib/risk/perp";

const RAW = 1_000_000;

const STAGE_LABEL: Record<TxStage, string> = {
  idle: "",
  building: "Building transaction…",
  simulating: "Simulating on Solana…",
  signing: "Approve in your wallet…",
  sending: "Submitting…",
  confirming: "Waiting for confirmation…",
  verifying: "Verifying on-chain amounts…",
  done: "Confirmed",
  error: "Failed",
};

export function TradeDialog({
  market,
  open,
  onOpenChange,
  defaultSide,
  defaultAmount,
}: {
  market: HedgeMarket | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultSide?: OutcomeSide;
  defaultAmount?: number;
}) {
  const { connection } = useConnection();
  const { signer } = useSigner();
  const qc = useQueryClient();
  const bal = useBalances(signer?.publicKey);
  const manualPositions = useManualPositions();
  const { asPerpPositions } = useLivePerpPositions(signer?.publicKey);
  const positions = React.useMemo(() => [...asPerpPositions, ...manualPositions], [asPerpPositions, manualPositions]);
  const upsert = useAppStore((s) => s.upsertActivity);
  const slippageDefault = useAppStore((s) => s.settings.slippageBps);
  const { prices } = usePrices();

  const relevantPos = React.useMemo(() => (market ? positions.filter((p) => p.asset === market.asset) : []), [positions, market]);
  const suggested: OutcomeSide | undefined = market && relevantPos[0] ? protectiveSide(relevantPos[0].side, market.direction) : undefined;

  const [side, setSide] = React.useState<OutcomeSide>(defaultSide ?? suggested ?? "yes");
  const [amount, setAmount] = React.useState<string>(defaultAmount ? defaultAmount.toFixed(2) : "10");
  const [slippageBps, setSlippageBps] = React.useState<number>(slippageDefault || DEFAULT_SLIPPAGE_BPS);
  const [ack, setAck] = React.useState(false);
  const [fresh, setFresh] = React.useState<{ snap: MarketSnapshot; authority: PublicKey; at: number } | null>(null);
  const [freshErr, setFreshErr] = React.useState<string | null>(null);
  const [stage, setStage] = React.useState<TxStage>("idle");
  const [sig, setSig] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [verified, setVerified] = React.useState<{ spent: number; received: number } | null>(null);
  const inflight = React.useRef(false);

  // reset when a new market opens
  React.useEffect(() => {
    if (!open || !market) return;
    setSide(defaultSide ?? suggested ?? "yes");
    setAmount(defaultAmount ? defaultAmount.toFixed(2) : "10");
    setAck(false);
    setStage("idle");
    setSig(null);
    setErr(null);
    setVerified(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, market?.pda]);

  // Always quote on a FRESH on-chain read of the market (refreshed every 10 s while open).
  React.useEffect(() => {
    if (!open || !market) return;
    let alive = true;
    const load = async () => {
      try {
        const m = await fetchFreshMarket(connection, new PublicKey(market.pda));
        if (!alive) return;
        if (!m) throw new Error("Market account not found");
        setFresh({
          snap: {
            lZero: i80f48ToNumber(m.lZero),
            reserveYes: i80f48ToNumber(m.reserveYes),
            reserveNo: i80f48ToNumber(m.reserveNo),
            endTs: m.endTs.toNumber(),
            lastAccrualTs: m.lastAccrualTs.toNumber(),
            resolved: m.resolved,
            winningSide: m.winningSide,
          },
          authority: m.authority,
          at: Date.now(),
        });
        setFreshErr(null);
      } catch (e) {
        if (alive) setFreshErr(e instanceof Error ? e.message : String(e));
      }
    };
    load();
    const id = setInterval(() => stage === "idle" && load(), 10_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [open, market, connection, stage]);

  const amt = Number(amount);
  const amountValid = Number.isFinite(amt) && amt >= 0.01 && amt <= 1_000_000 && /^\d*\.?\d{0,6}$/.test(amount);
  const direction = side === "yes" ? "usdcToYes" : "usdcToNo";

  const quote: SwapQuote | null = React.useMemo(() => {
    if (!fresh || !amountValid) return null;
    try {
      return quoteSwap(fresh.snap, direction, Math.round(amt * RAW));
    } catch {
      return null;
    }
  }, [fresh, amountValid, amt, direction]);
  const state = fresh ? marketState(fresh.snap) : null;
  const tradable = state && !state.resolved && !state.expired;
  const minOut = quote ? minOutput(quote, slippageBps) : 0;
  const tokens = quote ? quote.out / RAW : 0;
  const insufficient = bal.data ? amt > bal.data.usdc : false;
  const lowSol = bal.data ? bal.data.sol < 0.004 : false;
  const busy = stage !== "idle" && stage !== "done" && stage !== "error";

  async function submit() {
    if (!market || !signer || !quote || inflight.current) return; // duplicate-submission guard
    inflight.current = true;
    setErr(null);
    setSig(null);
    setVerified(null);
    const marketPk = new PublicKey(market.pda);
    let signature: string | undefined;
    try {
      signature = await executeSwap({
        connection,
        signer,
        market: marketPk,
        direction,
        amountInRaw: quote.amountIn,
        minOutputRaw: minOut,
        creatorAuthority: fresh?.authority,
        onStage: (s, extra) => {
          setStage(s);
          if (extra?.signature) {
            signature = extra.signature;
            setSig(extra.signature);
            upsert({
              signature: extra.signature,
              kind: "buy",
              wallet: signer.publicKey.toBase58(),
              marketPda: market.pda,
              marketName: market.name,
              side,
              status: "submitted",
              quoted: { amountIn: quote.amountIn / RAW, out: quote.out / RAW, fee: quote.fee / RAW },
              createdAt: Date.now(),
            });
          }
        },
      });
      setStage("verifying");
      const d = await verifyDeltas(connection, signature, signer.publicKey, outcomeMintFor(connection, marketPk, side));
      upsert({
        signature,
        kind: "buy",
        wallet: signer.publicKey.toBase58(),
        marketPda: market.pda,
        marketName: market.name,
        side,
        status: "confirmed",
        verified: d ?? undefined,
        createdAt: Date.now(),
      });
      if (d) setVerified({ spent: -d.collateralDelta, received: d.outcomeDelta });
      setStage("done");
      qc.invalidateQueries({ queryKey: ["balances"] });
      qc.invalidateQueries({ queryKey: ["markets"] });
    } catch (e) {
      const message = friendlyError(e);
      setErr(message);
      setStage("error");
      if (signature)
        upsert({ signature, kind: "buy", wallet: signer.publicKey.toBase58(), marketPda: market.pda, marketName: market.name, side, status: "failed", error: message, createdAt: Date.now() });
    } finally {
      inflight.current = false;
    }
  }

  if (!market) return null;
  const spot = prices[market.asset]?.price;
  const pays = side === "yes" ? `${market.asset} ${market.direction} ${price(market.strike, market.asset)}` : `${market.asset} ${market.direction === "below" ? "at or above" : "at or below"} ${price(market.strike, market.asset)}`;
  const protective = suggested === side;

  // Combined outcome at the trigger for the user's declared positions on this asset
  const settleBad = market.direction === "below" ? market.strike * 0.98 : market.strike * 1.02;
  const settleGood = market.direction === "below" ? market.strike * 1.02 : market.strike * 0.98;
  const scen = relevantPos.length && quote
    ? [settleBad, settleGood].map((px) => {
        const perp = relevantPos.reduce((s, p) => s + perpPnl(p, px), 0);
        const payout = sidePays(market, side, px) ? tokens : 0;
        return { px, perp, payout, combined: perp + payout - amt };
      })
    : null;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)} wide title={market.name} description={`pm-AMM market #${market.marketId} · ${timeLeft(market.endTs)} left · expires ${utcDate(market.endTs)}`}>
      <div className="grid gap-5 md:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-ink-2">Outcome</span>
              {suggested && <span className="text-[11.5px] text-ink-3">Protective side for your {relevantPos[0].side.toUpperCase()}: <b className="text-brand-600">{suggested.toUpperCase()}</b></span>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["yes", "no"] as const).map((s) => {
                const p = state ? (s === "yes" ? state.price : 1 - state.price) : s === "yes" ? market.yesPrice : 1 - market.yesPrice;
                const active = side === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSide(s)}
                    disabled={busy}
                    className={cn(
                      "rounded-[14px] border p-3 text-left transition-colors",
                      active ? "border-brand bg-brand-50/60 ring-2 ring-brand-100" : "border-line hover:border-line-2",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-ink">{s.toUpperCase()}</span>
                      {suggested === s && <Pill tone="brand">Protects</Pill>}
                    </div>
                    <div className="mt-1 text-[22px] font-semibold tracking-[-0.02em] num">{(p * 100).toFixed(1)}¢</div>
                    <div className="text-[11.5px] text-ink-3">{pct(p)} implied probability</div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[12px] text-ink-3">
              {side.toUpperCase()} pays <b className="text-ink-2">1 {COLLATERAL_SYMBOL} per token</b> if {pays} at resolution, otherwise 0.
            </p>
          </div>

          <Field label={`Amount (${COLLATERAL_SYMBOL})`} error={!amountValid && amount !== "" ? "Enter an amount ≥ 0.01 with at most 6 decimals." : insufficient ? `Insufficient ${COLLATERAL_SYMBOL} balance.` : undefined}>
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} suffix={bal.data ? `Bal ${num(bal.data.usdc)}` : COLLATERAL_SYMBOL} disabled={busy} aria-label="Amount to spend" />
          </Field>
          <div className="-mt-2 flex flex-wrap gap-1.5">
            {[5, 10, 25, 50, 100].map((v) => (
              <button key={v} type="button" onClick={() => setAmount(String(v))} disabled={busy} className="rounded-[9px] border border-line px-2.5 py-1 text-[12px] text-ink-2 hover:border-brand hover:text-brand-600 num">
                {v}
              </button>
            ))}
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2">
              Slippage tolerance <Hint text="The program reverts the swap (SlippageExceeded) if you would receive fewer tokens than the minimum below." />
            </div>
            <Segmented
              size="sm"
              value={String(slippageBps)}
              onChange={(v) => setSlippageBps(Math.min(MAX_SLIPPAGE_BPS, Number(v)))}
              options={[
                { value: "50", label: "0.5%" },
                { value: "100", label: "1%" },
                { value: "200", label: "2%" },
                { value: "500", label: "5%" },
              ]}
            />
          </div>

          <div className="rounded-[14px] border border-line bg-panel-2 p-3.5">
            <div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-ink">
              Resolution terms <TermsPill source={market.termsSource} long />
            </div>
            <p className="text-[12px] leading-relaxed text-ink-2">
              {market.termsSource !== "parsed"
                ? market.resolutionRule
                : `Third-party market. PRE-HEDGE parsed “${market.direction} ${price(market.strike, market.asset)}” from the title. The pm-AMM has no oracle: the creator (${shortAddr(market.authority)}) resolves it manually after expiry, so check the title's wording (touch vs. close) before relying on it.`}
            </p>
            <a href={explorerAccount(market.pda)} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] text-brand-600 hover:underline">
              Market account <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Quote / review */}
        <div className="space-y-3">
          <div className="rounded-[16px] border border-line p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-semibold">Live quote</span>
              <span className="text-[11px] text-ink-3">{fresh ? "fresh on-chain read" : freshErr ? "read failed" : "reading…"}</span>
            </div>
            {freshErr && <Notice tone="loss">Could not read the market: {freshErr}</Notice>}
            {!tradable && state && <Notice tone="warn">This market is {state.resolved ? "resolved" : "expired"}; no new trades.</Notice>}
            <dl className="space-y-2 text-[12.5px]">
              <Row k="You pay" v={amountValid ? `${num(amt)} ${COLLATERAL_SYMBOL}` : "—"} />
              <Row k="Protocol fee (2%)" v={quote ? `${num(quote.fee / RAW, 4)}` : "—"} hint="Charged on the USDC leg; split 50/50 between the PREDICT DAO and the market creator." />
              <Row k={`${side.toUpperCase()} tokens`} v={quote ? num(tokens, 4) : "—"} strong />
              <Row k="Avg price / token" v={quote ? `${num(quote.avgPrice, 4)}` : "—"} />
              <Row k="Price impact" v={quote ? `${(quote.priceImpact * 100).toFixed(2)} pts` : "—"} warn={!!quote && quote.priceImpact > 0.05} />
              <Row k={`Min received (${slippageBps / 100}%)`} v={quote ? num(minOut / RAW, 4) : "—"} />
              <div className="my-1 h-px bg-line" />
              <Row k="Payout if it wins" v={quote ? usd(tokens) : "—"} tone="gain" strong />
              <Row k="Net if it wins" v={quote ? usd(tokens - amt, { sign: true }) : "—"} tone="gain" />
              <Row k="Max loss (premium)" v={amountValid ? usd(-amt) : "—"} tone="loss" />
            </dl>
          </div>

          {scen && (
            <div className="rounded-[16px] border border-line p-4">
              <div className="mb-2 text-[12.5px] font-semibold">With your {relevantPos.map((p) => p.side.toUpperCase()).join(" + ")} ({market.asset})</div>
              <table className="w-full text-[12px] num">
                <thead>
                  <tr className="text-ink-3">
                    <th className="text-left font-normal">{market.asset} at</th>
                    <th className="text-right font-normal">Perp</th>
                    <th className="text-right font-normal">Combined</th>
                  </tr>
                </thead>
                <tbody>
                  {scen.map((r) => (
                    <tr key={r.px}>
                      <td className="py-1">{price(r.px, market.asset)}</td>
                      <td className={cn("py-1 text-right", r.perp < 0 ? "text-loss" : "text-gain")}>{usd(r.perp, { sign: true })}</td>
                      <td className={cn("py-1 text-right font-medium", r.combined < 0 ? "text-loss" : "text-gain")}>{usd(r.combined, { sign: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1.5 text-[11px] text-ink-3">Assumes the market resolves per its terms at expiry. Spot now: {price(spot, market.asset)}.</p>
            </div>
          )}

          {quote && quote.priceImpact > 0.1 && (
            <Notice tone="warn" icon={AlertTriangle}>
              Thin market: this order moves the {side.toUpperCase()} price by {(quote.priceImpact * 100).toFixed(1)} points (pool ≈ {usd(market.poolValueUsd, { decimals: 0 })}). You pay an average of {num(quote.avgPrice, 3)} per token. A smaller amount gets a better price.
            </Notice>
          )}

          {side && suggested && !protective &&<Notice tone="warn" icon={AlertTriangle}>This side pays when your position is already winning — it adds exposure rather than protection.</Notice>}

          <label className="flex cursor-pointer gap-2.5 rounded-[12px] bg-panel-2 p-3 text-[12px] leading-relaxed text-ink-2">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 accent-[var(--brand)]" disabled={busy} />
            <span>I understand this is a prediction-market position, not insurance. It pays only if the market resolves {side.toUpperCase()}, and I can lose the entire {amountValid ? usd(amt) : "amount"}{IS_MAINNET ? " of real USDC. Mainnet transactions are final" : ""}.</span>
          </label>

          {stage !== "idle" && (
            <div className={cn("rounded-[12px] border p-3 text-[12.5px]", stage === "error" ? "border-loss/30 bg-loss-50" : stage === "done" ? "border-gain/30 bg-gain-50" : "border-line")}>
              <div className="flex items-center gap-2 font-medium">
                {stage === "done" ? <CheckCircle2 className="h-4 w-4 text-gain" /> : stage === "error" ? <XCircle className="h-4 w-4 text-loss" /> : <Loader2 className="h-4 w-4 animate-spin text-brand" />}
                {STAGE_LABEL[stage]}
              </div>
              {err && <div className="mt-1 text-loss">{err}</div>}
              {verified && (
                <div className="mt-1 text-ink-2">
                  Verified on-chain: spent <b className="num">{num(verified.spent, 4)}</b> {COLLATERAL_SYMBOL}, received <b className="num">{num(verified.received, 4)}</b> {side.toUpperCase()}.
                </div>
              )}
              {sig && (
                <a href={explorerTx(sig)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-brand-600 hover:underline num">
                  {shortAddr(sig, 6)} on Solscan <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {!signer ? (
            <Notice tone="brand">{IS_MAINNET ? "Connect Phantom or Solflare (on Mainnet) to trade." : "Connect a wallet (or the 1-tap demo wallet) to trade."}</Notice>
          ) : stage === "done" ? (
            <Button className="w-full" variant="secondary" onClick={() => onOpenChange(false)}>
              <ShieldCheck className="h-4 w-4" /> Done
            </Button>
          ) : (
            <Button className="w-full" size="lg" onClick={submit} loading={busy} disabled={!quote || !ack || !tradable || insufficient || busy || quote.out <= 0}>
              {busy ? STAGE_LABEL[stage] : `Buy ${side.toUpperCase()} for ${amountValid ? usd(amt) : "—"}`}
            </Button>
          )}
          {signer && lowSol && <Notice tone="warn">Your wallet has very little SOL. Opening outcome-token accounts costs ~0.002 SOL each plus fees.</Notice>}
          <p className="text-center text-[11px] text-ink-3">You review and sign every transaction. PRE-HEDGE never signs for you.</p>
        </div>
      </div>
    </Dialog>
  );
}

function Row({ k, v, hint, strong, tone, warn }: { k: string; v: React.ReactNode; hint?: string; strong?: boolean; tone?: "gain" | "loss"; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="flex items-center gap-1 text-ink-3">
        {k}
        {hint && <Hint text={hint} />}
      </dt>
      <dd className={cn("num", strong && "font-semibold text-ink", tone === "gain" && "text-gain", tone === "loss" && "text-loss", warn && "text-warn")}>{v}</dd>
    </div>
  );
}
