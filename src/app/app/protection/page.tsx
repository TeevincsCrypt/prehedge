"use client";
import * as React from "react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Hourglass, ShieldCheck, Trophy, XCircle } from "lucide-react";
import { AppShell } from "@/components/shell";
import { AssetMark, Button, Empty, Hint, Notice, Panel, PanelHeader, Pill, Skeleton, Stat, Td, Th } from "@/components/ui";
import { useSigner } from "@/components/providers";
import { useHoldings, usePrices, type Holding } from "@/lib/hooks";
import { useAppStore, useHydrated, useManualPositions } from "@/lib/store";
import { cn, num, pct, price, shortAddr, timeLeft, usd, utcDate } from "@/lib/format";
import { COLLATERAL_SYMBOL, explorerAccount, explorerTx } from "@/lib/config";
import { executeClaim, friendlyError, verifyDeltas, type TxStage } from "@/lib/pmamm/trade";
import { perpPnl } from "@/lib/risk/perp";
import { sidePays } from "@/lib/risk/hedge";
import { SellAllDialog, SellDialog } from "@/components/sell-dialog";

export default function ProtectionPage() {
  const hydrated = useHydrated();
  const { signer } = useSigner();
  const { holdings, isLoading } = useHoldings(signer?.publicKey);
  const positions = useManualPositions();
  const { prices } = usePrices();
  const active = holdings.filter((h) => h.status === "active");
  const payout = holdings.filter((h) => h.status !== "lost").reduce((s, h) => s + h.tokens, 0);
  const mark = holdings.filter((h) => h.status !== "lost").reduce((s, h) => s + h.markValue, 0);
  const cost = holdings.reduce((s, h) => s + (h.costBasis ?? 0), 0);
  const claimable = holdings.filter((h) => h.status === "won").reduce((s, h) => s + h.tokens, 0);
  const sellable = holdings.filter((h) => h.status === "active" && h.market.tradable);
  const [selling, setSelling] = React.useState<Holding | null>(null);
  const [sellAll, setSellAll] = React.useState(false);

  return (
    <AppShell title="My Protection" subtitle="Outcome tokens in your wallet, read from Solana — with the exposure they protect">
      {!hydrated ? (
        <Skeleton className="h-40" />
      ) : !signer ? (
        <Panel><Empty icon={ShieldCheck} title="Connect a wallet" body="Your protection is read directly from your wallet's pm-AMM outcome-token balances." /></Panel>
      ) : (
        <>
          <Panel className="grid grid-cols-2 divide-line md:grid-cols-4 md:divide-x">
            <Stat icon={ShieldCheck} label="Active hedges" value={active.length} foot={<span>{holdings.length} outcome positions total</span>} />
            <Stat icon={Trophy} tone="gain" label="Max payout" value={usd(payout)} foot={<span>if every held side wins</span>} />
            <Stat icon={Hourglass} tone="violet" label="Mark value" value={usd(mark)} foot={<span>tokens × current probability</span>} hint="Indicative only. Use Sell on a row for the exact amount the pool would pay back (after the 2% fee and price impact)." />
            <Stat icon={CheckCircle2} tone="brand" label="Claimable now" value={usd(claimable)} foot={<span>cost basis tracked {usd(cost)}</span>} />
          </Panel>

          <Panel className="mt-4 overflow-hidden">
            <PanelHeader
              title="Outcome positions"
              subtitle={`Wallet ${shortAddr(signer.publicKey.toBase58())} · ${COLLATERAL_SYMBOL} paid out 1:1 to the winning side after resolution · sell back any time before expiry`}
              right={sellable.length > 0 ? <Button size="sm" variant="secondary" onClick={() => setSellAll(true)}>Sell all ({sellable.length})</Button> : undefined}
            />
            {isLoading ? (
              <div className="space-y-2 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
            ) : holdings.length === 0 ? (
              <Empty icon={ShieldCheck} title="No protection yet" body="Buy YES/NO outcome tokens on a hedge market and they will appear here." action={<Link href="/app/markets"><Button>Browse hedge markets</Button></Link>} />
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full">
                  <thead className="border-y border-line bg-panel-2/60">
                    <tr><Th>Market</Th><Th>Side</Th><Th className="text-right">Tokens</Th><Th className="text-right">Cost</Th><Th className="text-right">Probability</Th><Th className="text-right">Payout</Th><Th>Expiry</Th><Th>Status</Th><Th /></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {holdings.map((h) => <HoldingRow key={h.market.pda + h.side} h={h} onSell={setSelling} />)}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {holdings.length > 0 && positions.length > 0 && (
            <Panel className="mt-4">
              <PanelHeader title="Exposure vs. protection" subtitle="Each hedge next to the declared position it offsets, at the hedge's trigger" />
              <div className="grid gap-3 p-5 md:grid-cols-2">
                {holdings.filter((h) => h.status === "active" && h.market.terms).map((h) => {
                  const t = h.market.terms!;
                  const ps = positions.filter((p) => p.asset === t.asset);
                  if (!ps.length) return null;
                  const trig = t.direction === "below" ? t.strike * 0.99 : t.strike * 1.01;
                  const perp = ps.reduce((s, p) => s + perpPnl(p, trig), 0);
                  const pays = sidePays(t, h.side, trig);
                  const c = h.costBasis ?? h.markValue;
                  return (
                    <div key={h.market.pda + h.side} className="rounded-[14px] border border-line p-4">
                      <div className="flex items-center gap-2 text-[13px] font-semibold"><AssetMark asset={t.asset} size={22} /> {ps.map((p) => `${p.side.toUpperCase()} ${usd(p.sizeUsd, { decimals: 0 })}`).join(" + ")}</div>
                      <div className="mt-1 text-[12px] text-ink-3">Protected by {h.side.toUpperCase()} on “{h.market.name}”</div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] num">
                        <div className="rounded-[10px] bg-panel-2 p-2"><div className="text-ink-3">{t.asset} at {price(trig, t.asset)}</div><div className="font-semibold text-loss">{usd(perp, { sign: true })}</div></div>
                        <div className="rounded-[10px] bg-panel-2 p-2"><div className="text-ink-3">Hedge</div><div className={cn("font-semibold", pays ? "text-gain" : "text-ink-2")}>{usd(pays ? h.tokens - c : -c, { sign: true })}</div></div>
                        <div className="rounded-[10px] bg-panel-2 p-2"><div className="text-ink-3">Combined</div><div className="font-semibold">{usd(perp + (pays ? h.tokens : 0) - c, { sign: true })}</div></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}
          <Notice tone="neutral" className="mt-4">
            Spot reference: {(["SOL", "BTC", "ETH"] as const).map((a) => `${a} ${price(prices[a]?.price, a)}`).join(" · ")} (Pyth). Market status comes from the pm-AMM account: resolution is set by each market&apos;s authority and is never inferred by PRE-HEDGE.
          </Notice>
        </>
      )}
      <SellDialog holding={selling} onOpenChange={(o) => !o && setSelling(null)} />
      <SellAllDialog holdings={sellable} open={sellAll} onOpenChange={setSellAll} />
    </AppShell>
  );
}

function HoldingRow({ h, onSell }: { h: Holding; onSell: (h: Holding) => void }) {
  const { connection } = useConnection();
  const { signer } = useSigner();
  const qc = useQueryClient();
  const upsert = useAppStore((s) => s.upsertActivity);
  const [stage, setStage] = React.useState<TxStage>("idle");
  const [err, setErr] = React.useState<string | null>(null);
  const [sig, setSig] = React.useState<string | null>(null);
  const lock = React.useRef(false);
  const p = h.side === "yes" ? h.market.yesPrice : 1 - h.market.yesPrice;
  const res = h.market.registry?.resolution;

  async function claim() {
    if (!signer || lock.current) return;
    lock.current = true;
    setErr(null);
    let signature: string | undefined;
    try {
      signature = await executeClaim({
        connection,
        signer,
        market: new PublicKey(h.market.pda),
        onStage: (s, x) => {
          setStage(s);
          if (x?.signature) {
            signature = x.signature;
            setSig(x.signature);
            upsert({ signature: x.signature, kind: "claim", wallet: signer.publicKey.toBase58(), marketPda: h.market.pda, marketName: h.market.name, side: h.side, status: "submitted", createdAt: Date.now() });
          }
        },
      });
      const d = await verifyDeltas(connection, signature, signer.publicKey);
      upsert({ signature, kind: "claim", wallet: signer.publicKey.toBase58(), marketPda: h.market.pda, marketName: h.market.name, side: h.side, status: "confirmed", verified: d ?? undefined, createdAt: Date.now() });
      setStage("done");
      qc.invalidateQueries({ queryKey: ["balances"] });
    } catch (e) {
      const m = friendlyError(e);
      setErr(m);
      setStage("error");
      if (signature) upsert({ signature, kind: "claim", wallet: signer.publicKey.toBase58(), marketPda: h.market.pda, marketName: h.market.name, side: h.side, status: "failed", error: m, createdAt: Date.now() });
    } finally {
      lock.current = false;
    }
  }

  const statusPill =
    h.status === "active" ? <Pill tone="violet" dot>Active</Pill> : h.status === "awaiting-resolution" ? <Pill tone="warn" dot>{h.market.tripped ? "Touched · awaiting resolution" : "Awaiting resolution"}</Pill> : h.status === "won" ? <Pill tone="gain" dot>Won</Pill> : <Pill tone="loss" dot>Lost</Pill>;

  return (
    <tr className="align-top">
      <Td className="max-w-[300px]">
        <div className="flex items-center gap-2.5">
          {h.market.terms && <AssetMark asset={h.market.terms.asset} size={24} />}
          <div className="min-w-0">
            <div className="truncate font-medium" title={h.market.name}>{h.market.name}</div>
            <a href={explorerAccount(h.market.pda)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-brand-600">#{h.market.marketId} <ExternalLink className="h-2.5 w-2.5" /></a>
            {res && <div className="mt-0.5 text-[11px] text-ink-3">Settled on Pyth {price(res.settlePrice)} → {res.outcome.toUpperCase()} · <a className="text-brand-600 hover:underline" href={explorerTx(res.resolveTx)} target="_blank" rel="noreferrer">resolve tx</a></div>}
          </div>
        </div>
      </Td>
      <Td><Pill tone={h.side === "yes" ? "violet" : "neutral"}>{h.side.toUpperCase()}</Pill></Td>
      <Td className="text-right num">{num(h.tokens, 4)}</Td>
      <Td className="text-right num">{h.costBasis === null ? <span className="inline-flex items-center gap-1 text-ink-3">n/a <Hint text="Acquired outside PRE-HEDGE (or before tracking), so the cost basis is unknown." /></span> : usd(h.costBasis)}</Td>
      <Td className="text-right num">{h.status === "active" ? pct(p) : "—"}</Td>
      <Td className="text-right font-medium text-gain num">{h.status === "lost" ? <span className="text-ink-3">$0.00</span> : usd(h.tokens)}</Td>
      <Td><div>{timeLeft(h.market.endTs)}</div><div className="text-[11px] text-ink-3">{utcDate(h.market.endTs)}</div></Td>
      <Td>{statusPill}</Td>
      <Td className="text-right">
        {h.status === "active" && h.market.tradable && (
          <Button size="sm" variant="secondary" onClick={() => onSell(h)}>Sell</Button>
        )}
        {h.status === "won" && stage !== "done" && (
          <Button size="sm" onClick={claim} loading={stage !== "idle" && stage !== "error"}>Claim {usd(h.tokens)}</Button>
        )}
        {stage === "done" && <span className="inline-flex items-center gap-1 text-[12px] text-gain"><CheckCircle2 className="h-3.5 w-3.5" /> Claimed</span>}
        {err && <div className="mt-1 flex max-w-[220px] items-start gap-1 whitespace-normal text-[11px] text-loss"><XCircle className="mt-0.5 h-3 w-3 shrink-0" />{err}</div>}
        {sig && <a href={explorerTx(sig)} target="_blank" rel="noreferrer" className="mt-1 block text-[11px] text-brand-600 hover:underline">view tx</a>}
      </Td>
    </tr>
  );
}
