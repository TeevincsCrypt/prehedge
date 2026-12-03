"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "@solana/wallet-adapter-react";
import { ExternalLink, History } from "lucide-react";
import { AppShell } from "@/components/shell";
import { Empty, Notice, Panel, PanelHeader, Pill, Skeleton, Td, Th } from "@/components/ui";
import { StatusPill } from "@/components/common";
import { useSigner } from "@/components/providers";
import { useAppStore, useHydrated } from "@/lib/store";
import { ago, cn, num, shortAddr, usd } from "@/lib/format";
import { COLLATERAL_SYMBOL, PM_AMM_PROGRAM_ID, explorerTx } from "@/lib/config";

interface ChainTx {
  signature: string;
  blockTime: number | null;
  ok: boolean;
  instructions: string[];
  collateralDelta: number | null;
}

export default function ActivityPage() {
  const hydrated = useHydrated();
  const { signer } = useSigner();
  const { connection } = useConnection();
  const local = useAppStore((s) => s.activity);
  const mine = signer ? local.filter((a) => a.wallet === signer.publicKey.toBase58()) : local;

  const chain = useQuery<ChainTx[]>({
    queryKey: ["chain-activity", signer?.publicKey.toBase58()],
    enabled: !!signer,
    refetchInterval: 60_000,
    queryFn: async () => {
      const sigs = await connection.getSignaturesForAddress(signer!.publicKey, { limit: 25 });
      if (!sigs.length) return [];
      const txs = await connection.getParsedTransactions(sigs.map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
      const pid = PM_AMM_PROGRAM_ID.toBase58();
      const owner = signer!.publicKey.toBase58();
      const out: ChainTx[] = [];
      txs.forEach((tx, i) => {
        if (!tx) return;
        const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
        if (!keys.includes(pid)) return;
        const ixs = (tx.meta?.logMessages ?? []).filter((l) => l.startsWith("Program log: Instruction: ")).map((l) => l.replace("Program log: Instruction: ", ""));
        const usdc = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
        const pre = tx.meta?.preTokenBalances?.filter((b) => b.owner === owner && b.mint === usdc).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount ?? 0), 0) ?? 0;
        const post = tx.meta?.postTokenBalances?.filter((b) => b.owner === owner && b.mint === usdc).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount ?? 0), 0) ?? 0;
        out.push({ signature: sigs[i].signature, blockTime: tx.blockTime ?? null, ok: !tx.meta?.err, instructions: Array.from(new Set(ixs.filter((x) => !/Create|Idempotent|InitializeAccount|GetAccountDataSize|Transfer|MintTo|Burn/.test(x)))), collateralDelta: post - pre });
      });
      return out;
    },
  });

  return (
    <AppShell title="Activity" subtitle="Every transaction, with its Solana signature">
      {!hydrated ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="space-y-4">
          <Panel className="overflow-hidden">
            <PanelHeader title="Submitted from PRE-HEDGE" subtitle="Quoted vs. verified amounts (read back from the confirmed transaction)" />
            {mine.length === 0 ? (
              <Empty icon={History} title="Nothing yet" body="Buy protection or claim winnings and the transactions appear here." />
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full">
                  <thead className="border-y border-line bg-panel-2/60"><tr><Th>Signature</Th><Th>Type</Th><Th>Market</Th><Th className="text-right">Quoted</Th><Th className="text-right">Verified {COLLATERAL_SYMBOL}</Th><Th className="text-right">Verified tokens</Th><Th>Status</Th><Th className="text-right">When</Th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {mine.map((a) => (
                      <tr key={a.signature}>
                        <Td><a href={explorerTx(a.signature)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-brand-600 num">{shortAddr(a.signature, 5)} <ExternalLink className="h-3 w-3" /></a></Td>
                        <Td><Pill tone={a.kind === "claim" ? "gain" : a.kind.startsWith("perp") ? "brand" : "violet"}>{a.kind === "buy" ? `Buy ${a.side?.toUpperCase()}` : a.kind === "claim" ? "Claim" : a.kind === "perp-open" ? "Open perp" : a.kind === "perp-close" ? "Close perp" : a.kind}</Pill>
                          {a.perp && <div className={cn("mt-1 text-[11px]", a.perp.outcome === "executed" ? "text-gain" : "text-warn")}>{a.perp.outcome === "executed" ? "Filled by keeper" : a.perp.outcome === "refunded" ? "Not filled · refunded" : "Awaiting keeper"}{a.perp.keeperSignature && <> · <a href={explorerTx(a.perp.keeperSignature)} target="_blank" rel="noreferrer" className="underline">fill tx</a></>}</div>}</Td>
                        <Td className="max-w-[280px] truncate">{a.marketName ?? "—"}</Td>
                        <Td className="text-right text-ink-3 num">{a.quoted ? `${num(a.quoted.amountIn)} → ${num(a.quoted.out)}` : "—"}</Td>
                        <Td className="text-right num">{a.verified ? usd(a.verified.collateralDelta, { sign: true }) : "—"}</Td>
                        <Td className="text-right num">{a.verified && a.verified.outcomeDelta ? `+${num(a.verified.outcomeDelta, 4)}` : "—"}</Td>
                        <Td><StatusPill status={a.status} />{a.error && <div className="mt-1 max-w-[220px] whitespace-normal text-[11px] text-loss">{a.error}</div>}</Td>
                        <Td className="text-right text-ink-3">{ago(a.createdAt / 1000)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel className="overflow-hidden">
            <PanelHeader title="On-chain pm-AMM history" subtitle={signer ? `Last 25 transactions of ${shortAddr(signer.publicKey.toBase58())} that touched the pm-AMM program` : "Connect a wallet"} />
            {!signer ? (
              <Empty icon={History} title="Connect a wallet" body="We read your transaction history directly from Solana RPC." />
            ) : chain.isLoading ? (
              <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            ) : chain.error ? (
              <div className="p-5"><Notice tone="loss">RPC error: {(chain.error as Error).message}</Notice></div>
            ) : !chain.data?.length ? (
              <Empty icon={History} title="No pm-AMM transactions found" body="Only transactions that involve the PREDICT pm-AMM program are listed." />
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full">
                  <thead className="border-y border-line bg-panel-2/60"><tr><Th>Signature</Th><Th>Instructions</Th><Th className="text-right">{COLLATERAL_SYMBOL} change</Th><Th>Result</Th><Th className="text-right">When</Th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {chain.data.map((t) => (
                      <tr key={t.signature}>
                        <Td><a href={explorerTx(t.signature)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-brand-600 num">{shortAddr(t.signature, 5)} <ExternalLink className="h-3 w-3" /></a></Td>
                        <Td><div className="flex flex-wrap gap-1">{t.instructions.length ? t.instructions.map((i) => <Pill key={i}>{i}</Pill>) : <span className="text-ink-3">—</span>}</div></Td>
                        <Td className="text-right num">{t.collateralDelta === null ? "—" : usd(t.collateralDelta, { sign: true })}</Td>
                        <Td>{t.ok ? <Pill tone="gain" dot>Success</Pill> : <Pill tone="loss" dot>Failed</Pill>}</Td>
                        <Td className="text-right text-ink-3">{t.blockTime ? ago(t.blockTime) : "—"}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
