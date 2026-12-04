"use client";
import * as React from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import { Button, Dialog, Hint, Notice, Segmented } from "@/components/ui";
import { useSigner } from "@/components/providers";
import { COLLATERAL_SYMBOL, explorerTx } from "@/lib/config";
import { cn, num, usd } from "@/lib/format";
import { useAppStore } from "@/lib/store";
import type { Holding } from "@/lib/hooks";
import { minOutput, type MarketSnapshot } from "@/lib/pmamm/quote";
import { friendlyError, type TxStage } from "@/lib/pmamm/trade";
import { RAW, quoteSell, readSnapshot, sellOutcome, tokensRawFor } from "@/lib/pmamm/sell";

const STAGE: Record<TxStage, string> = {
  idle: "",
  building: "Reading the pool…",
  simulating: "Simulating on Solana…",
  signing: "Approve in your wallet…",
  sending: "Submitting…",
  confirming: "Waiting for confirmation…",
  verifying: "Verifying the amount received…",
  done: "Sold",
  error: "Failed",
};
const SLIPPAGE = [
  { value: "50", label: "0.5%" },
  { value: "100", label: "1%" },
  { value: "200", label: "2%" },
  { value: "500", label: "5%" },
];

function useFreshSnapshot(pda: string | null) {
  const { connection } = useConnection();
  const [snap, setSnap] = React.useState<MarketSnapshot | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!pda) return;
    let alive = true;
    const load = () => readSnapshot(connection, pda).then((r) => alive && (setSnap(r.snap), setErr(null))).catch((e) => alive && setErr(e instanceof Error ? e.message : String(e)));
    load();
    const t = setInterval(load, 10_000);
    return () => { alive = false; clearInterval(t); };
  }, [pda, connection]);
  return { snap, err };
}

function record(upsert: ReturnType<typeof useAppStore.getState>["upsertActivity"], h: Holding, wallet: string, patch: Partial<Parameters<typeof upsert>[0]> & { signature: string }) {
  upsert({ kind: "sell", wallet, marketPda: h.market.pda, marketName: h.market.name, side: h.side, status: "submitted", createdAt: Date.now(), ...patch });
}

/** Sell some or all of one hedge back to its pool. */
export function SellDialog({ holding, onOpenChange }: { holding: Holding | null; onOpenChange: (o: boolean) => void }) {
  const { connection } = useConnection();
  const { signer } = useSigner();
  const qc = useQueryClient();
  const upsert = useAppStore((s) => s.upsertActivity);
  const [fraction, setFraction] = React.useState("1");
  const [slip, setSlip] = React.useState("100");
  const [stage, setStage] = React.useState<TxStage>("idle");
  const [err, setErr] = React.useState<string | null>(null);
  const [sig, setSig] = React.useState<string | null>(null);
  const [received, setReceived] = React.useState<number | null>(null);
  const lock = React.useRef(false);
  const { snap, err: snapErr } = useFreshSnapshot(holding?.market.pda ?? null);
  React.useEffect(() => { if (holding) { setStage("idle"); setErr(null); setSig(null); setReceived(null); setFraction("1"); } }, [holding]);
  if (!holding) return null;
  const h = holding;
  const busy = !["idle", "done", "error"].includes(stage);
  const tokensRaw = tokensRawFor(h.tokens, Number(fraction));
  let quote: ReturnType<typeof quoteSell> | null = null;
  let quoteErr: string | null = null;
  try { quote = snap && tokensRaw > 0 ? quoteSell(snap, h.side, tokensRaw) : null; } catch (e) { quoteErr = e instanceof Error ? e.message : String(e); }
  const costShare = h.costBasis === null ? null : h.costBasis * Number(fraction);
  const proceeds = quote ? quote.out / RAW : null;

  async function submit() {
    if (!signer || !quote || lock.current) return;
    lock.current = true;
    setErr(null);
    let signature: string | undefined;
    const wallet = signer.publicKey.toBase58();
    try {
      const r = await sellOutcome({
        connection, signer, pda: h.market.pda, side: h.side, tokensRaw, slippageBps: Number(slip),
        onStage: (s, x) => {
          setStage(s);
          if (x?.signature) { signature = x.signature; setSig(x.signature); record(upsert, h, wallet, { signature: x.signature, quoted: { amountIn: tokensRaw / RAW, out: quote!.out / RAW, fee: quote!.fee / RAW } }); }
        },
      });
      record(upsert, h, wallet, { signature: r.signature, status: "confirmed", verified: r.verified ?? undefined });
      setReceived(r.verified ? r.verified.collateralDelta : r.quote.out / RAW);
      setStage("done");
    } catch (e) {
      const m = friendlyError(e);
      setErr(m);
      setStage("error");
      if (signature) record(upsert, h, wallet, { signature, status: "failed", error: m });
    } finally {
      lock.current = false;
      qc.invalidateQueries({ queryKey: ["balances"] });
      qc.invalidateQueries({ queryKey: ["markets"] });
    }
  }

  return (
    <Dialog open={!!holding} onOpenChange={(o) => !busy && onOpenChange(o)} title={`Sell ${h.side.toUpperCase()} · ${h.market.name}`} description="Exit the hedge before expiry by selling the tokens back to the pm-AMM pool.">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-ink-2">Amount</span>
          <Segmented size="sm" value={fraction} onChange={setFraction} options={[{ value: "0.25", label: "25%" }, { value: "0.5", label: "50%" }, { value: "0.75", label: "75%" }, { value: "1", label: "All" }]} />
        </div>
        <div className="space-y-1.5 rounded-[16px] bg-panel-2 p-3.5 text-[12.5px]">
          <Row k="You sell" v={`${num(tokensRaw / RAW, 4)} ${h.side.toUpperCase()}`} />
          <Row k={`You receive (after 2% fee)`} v={proceeds === null ? "—" : `${num(proceeds, 4)} ${COLLATERAL_SYMBOL}`} strong />
          <Row k="Average price / token" v={quote ? num(quote.avgPrice, 4) : "—"} />
          <Row k="Price impact" v={quote ? `${(quote.priceImpact * 100).toFixed(2)} pts` : "—"} />
          <Row k={`Minimum (${Number(slip) / 100}% slippage)`} v={quote ? `${num(minOutput(quote, Number(slip)) / RAW, 4)} ${COLLATERAL_SYMBOL}` : "—"} />
          <Row
            k="P&L on this hedge"
            hint="Proceeds minus the share of what you paid (cost read from your confirmed purchase transactions)."
            v={proceeds === null || costShare === null ? (costShare === null ? "cost unknown" : "—") : usd(proceeds - costShare, { sign: true })}
            tone={proceeds !== null && costShare !== null ? (proceeds - costShare < 0 ? "loss" : "gain") : undefined}
          />
        </div>
        <div className="flex items-center justify-between"><span className="text-[12px] text-ink-2">Max slippage</span><Segmented size="sm" value={slip} onChange={setSlip} options={SLIPPAGE} /></div>
        {(snapErr || quoteErr) && <Notice tone="warn">{quoteErr ?? snapErr}</Notice>}
        {stage !== "idle" && (
          <div className={cn("rounded-[14px] border p-3 text-[12.5px]", stage === "error" ? "border-loss/30 bg-loss-50" : stage === "done" ? "border-gain/30 bg-gain-50" : "border-line")}>
            <div className="flex items-center gap-2 font-medium">
              {stage === "done" ? <CheckCircle2 className="h-4 w-4 text-gain" /> : stage === "error" ? <XCircle className="h-4 w-4 text-loss" /> : <Loader2 className="h-4 w-4 animate-spin text-brand" />}
              {stage === "done" ? `Sold · received ${num(received ?? 0, 4)} ${COLLATERAL_SYMBOL} (verified on-chain)` : STAGE[stage]}
            </div>
            {err && <div className="mt-1 text-loss">{err}</div>}
            {sig && <a href={explorerTx(sig)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-brand-600 hover:underline">View transaction <ExternalLink className="h-3 w-3" /></a>}
          </div>
        )}
        {stage === "done" ? (
          <Button className="w-full" variant="secondary" onClick={() => onOpenChange(false)}>Done</Button>
        ) : (
          <Button className="w-full" size="lg" variant="dark" onClick={submit} loading={busy} disabled={!signer || !quote || busy || quote.out <= 0}>
            {busy ? STAGE[stage].replace(/…$/, "") : `Sell for ${proceeds === null ? "—" : `${num(proceeds, 2)} ${COLLATERAL_SYMBOL}`}`}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

type RowState = { status: "pending" | "running" | "done" | "error" | "skipped"; detail?: string; signature?: string; received?: number };

/** Sell every active hedge, one transaction each. */
export function SellAllDialog({ holdings, open, onOpenChange }: { holdings: Holding[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { connection } = useConnection();
  const { signer } = useSigner();
  const qc = useQueryClient();
  const upsert = useAppStore((s) => s.upsertActivity);
  const [state, setState] = React.useState<Record<string, RowState>>({});
  const [running, setRunning] = React.useState(false);
  const key = (h: Holding) => h.market.pda + h.side;
  React.useEffect(() => { if (open) setState({}); }, [open]);
  const finished = Object.keys(state).length > 0 && !running;

  async function runAll() {
    if (!signer || running) return;
    setRunning(true);
    const wallet = signer.publicKey.toBase58();
    for (const h of holdings) {
      const k = key(h);
      setState((s) => ({ ...s, [k]: { status: "running" } }));
      let signature: string | undefined;
      try {
        const tokensRaw = tokensRawFor(h.tokens, 1);
        const r = await sellOutcome({
          connection, signer, pda: h.market.pda, side: h.side, tokensRaw, slippageBps: 200,
          onStage: (st, x) => {
            if (x?.signature) { signature = x.signature; record(upsert, h, wallet, { signature: x.signature }); }
            setState((s) => ({ ...s, [k]: { ...s[k], status: "running", detail: STAGE[st] } }));
          },
        });
        record(upsert, h, wallet, { signature: r.signature, status: "confirmed", verified: r.verified ?? undefined });
        setState((s) => ({ ...s, [k]: { status: "done", signature: r.signature, received: r.verified ? r.verified.collateralDelta : r.quote.out / RAW } }));
      } catch (e) {
        const m = friendlyError(e);
        if (signature) record(upsert, h, wallet, { signature, status: "failed", error: m });
        const rejected = /rejected the transaction/i.test(m);
        setState((s) => ({ ...s, [k]: { status: "error", detail: m, signature } }));
        if (rejected) break; // the user said no: stop asking for the remaining signatures
      }
    }
    setRunning(false);
    qc.invalidateQueries({ queryKey: ["balances"] });
    qc.invalidateQueries({ queryKey: ["markets"] });
  }

  const total = Object.values(state).reduce((s, r) => s + (r.received ?? 0), 0);
  return (
    <Dialog open={open} onOpenChange={(o) => !running && onOpenChange(o)} title="Sell all active hedges" description={`Sells every active hedge back to its pool at market (max 2% slippage each). One signature per market.`}>
      <div className="space-y-3">
        {holdings.length === 0 ? (
          <Notice tone="neutral">No active hedges to sell. Resolved ones are claimed (or worthless), and markets that have expired or been touched can no longer be traded.</Notice>
        ) : (
          <ul className="divide-y divide-line rounded-[16px] bg-panel-2 text-[12.5px]">
            {holdings.map((h) => {
              const r = state[key(h)];
              return (
                <li key={key(h)} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink" title={h.market.name}>{h.market.name}</div>
                    <div className="text-ink-3">{num(h.tokens, 4)} {h.side.toUpperCase()} · mark {usd(h.markValue)}</div>
                    {r?.detail && r.status !== "done" && <div className={cn("mt-0.5", r.status === "error" ? "text-loss" : "text-ink-3")}>{r.detail}</div>}
                  </div>
                  <div className="shrink-0 text-right">
                    {!r ? <span className="text-ink-3">queued</span> : r.status === "running" ? <Loader2 className="ml-auto h-4 w-4 animate-spin text-brand" /> : r.status === "done" ? <span className="text-gain num">+{num(r.received ?? 0, 4)}</span> : <XCircle className="ml-auto h-4 w-4 text-loss" />}
                    {r?.signature && <a href={explorerTx(r.signature)} target="_blank" rel="noreferrer" className="block text-[11px] text-brand-600 hover:underline">tx</a>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {finished && <Notice tone="gain" icon={CheckCircle2}>Received {num(total, 4)} {COLLATERAL_SYMBOL} in total (verified from the confirmed transactions).</Notice>}
        {finished ? (
          <Button className="w-full" variant="secondary" onClick={() => onOpenChange(false)}>Done</Button>
        ) : (
          <Button className="w-full" size="lg" variant="dark" onClick={runAll} loading={running} disabled={!signer || running || holdings.length === 0}>
            {running ? "Selling…" : `Sell ${holdings.length} hedge${holdings.length === 1 ? "" : "s"}`}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

function Row({ k, v, strong, tone, hint }: { k: string; v: string; strong?: boolean; tone?: "gain" | "loss"; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-1 text-ink-3">{k}{hint && <Hint text={hint} />}</span>
      <span className={cn("num", strong && "font-semibold text-ink", tone === "gain" && "text-gain", tone === "loss" && "text-loss")}>{v}</span>
    </div>
  );
}
