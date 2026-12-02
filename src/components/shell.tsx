"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Activity,
  ChevronDown,
  Copy,
  Droplets,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { cn, price, shortAddr, ago, usd } from "@/lib/format";
import { requestFaucet, useSigner } from "@/components/providers";
import { useBalances, useNetworkCheck, usePrices } from "@/lib/hooks";
import { Button, Dialog, Notice, Pill } from "@/components/ui";
import { CLUSTER, COLLATERAL_SYMBOL } from "@/lib/config";
import { useAppStore } from "@/lib/store";

export const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/exposure", label: "My Exposure", icon: Activity },
  { href: "/app/markets", label: "Hedge Markets", icon: Store },
  { href: "/app/simulator", label: "Hedge Simulator", icon: SlidersHorizontal },
  { href: "/app/protection", label: "My Protection", icon: ShieldCheck },
  { href: "/app/activity", label: "Activity", icon: History },
] as const;

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2.5", className)} aria-label="PRE-HEDGE home">
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-[11px] bg-brand shadow-[0_6px_14px_-6px_rgba(242,85,44,0.7)]">
        <svg viewBox="0 0 64 64" className="h-5 w-5" aria-hidden>
          <path d="M32 9 15 16v12c0 11.5 7.3 20.2 17 24 9.7-3.8 17-12.5 17-24V16L32 9Z" fill="none" stroke="#fff" strokeWidth="5.5" strokeLinejoin="round" />
          <path d="m23 33 7-7 4.5 4.5L42 23" fill="none" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {!compact && <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink">PRE-HEDGE</span>}
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const positions = useAppStore((s) => s.positions.length);
  return (
    <nav className="space-y-1" aria-label="Primary">
      {NAV.map((n) => {
        const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-[12px] px-2.5 py-2 text-[13.5px] font-medium transition-colors",
              active ? "bg-brand text-white shadow-[0_6px_16px_-8px_rgba(242,85,44,0.8)]" : "text-ink-2 hover:bg-panel hover:text-ink",
            )}
          >
            <span
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-[9px] border",
                active ? "border-white/25 bg-white/15" : "border-line bg-panel group-hover:border-line-2",
              )}
            >
              <n.icon className="h-[15px] w-[15px]" />
            </span>
            {n.label}
            {n.href === "/app/exposure" && positions > 0 && (
              <span className={cn("ml-auto rounded-md px-1.5 text-[11px] num", active ? "bg-white/20" : "bg-brand-50 text-brand-600")}>{positions}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function LivePrices() {
  const { prices, isLoading } = usePrices();
  return (
    <div>
      <div className="mb-2 flex items-center justify-between px-2.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-3">Pyth prices</span>
        <span className="flex items-center gap-1 text-[10.5px] text-ink-3">
          <span className="ph-live-dot h-1.5 w-1.5 rounded-full bg-gain" /> on-chain
        </span>
      </div>
      <div className="space-y-0.5">
        {(["SOL", "BTC", "ETH"] as const).map((a) => {
          const p = prices[a];
          return (
            <div key={a} className="flex items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[13px]">
              <span className="text-ink-2">{a}/USD</span>
              {p ? (
                <span className="flex items-center gap-1.5">
                  <span className="font-medium text-ink num">{price(p.price, a)}</span>
                  <span className={cn("text-[10.5px] num", p.stale ? "text-warn" : "text-ink-3")} title={`Published ${ago(p.publishTime)} on ${p.cluster}`}>
                    {p.stale ? "stale" : ago(p.publishTime).replace(" ago", "")}
                  </span>
                </span>
              ) : (
                <span className="text-ink-3">{isLoading ? "…" : "n/a"}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SidebarSearch({ onNavigate }: { onNavigate?: () => void }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/app/markets${q ? `?q=${encodeURIComponent(q)}` : ""}`);
        onNavigate?.();
      }}
      className="flex h-10 items-center gap-2 rounded-[12px] border border-line bg-panel px-3 text-ink-3 focus-within:border-brand"
      role="search"
    >
      <Search className="h-4 w-4" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search hedge markets" className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3" />
    </form>
  );
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6">
      <SidebarSearch onNavigate={onNavigate} />
      <NavList onNavigate={onNavigate} />
      <LivePrices />
      <div className="mt-auto">
        <WalletCard />
      </div>
    </div>
  );
}

export function WalletCard() {
  const { signer, burner } = useSigner();
  const bal = useBalances(signer?.publicKey);
  const [open, setOpen] = React.useState(false);
  if (!signer)
    return (
      <div className="rounded-[14px] border border-line bg-panel p-3">
        <div className="text-[12.5px] font-medium text-ink">No wallet connected</div>
        <div className="mt-0.5 text-[11.5px] text-ink-3">Connect to trade on the pm-AMM.</div>
        <Button size="sm" className="mt-2.5 w-full" onClick={() => setOpen(true)}>
          <Wallet className="h-3.5 w-3.5" /> Connect
        </Button>
        <ConnectDialog open={open} onOpenChange={setOpen} />
      </div>
    );
  return (
    <div className="flex items-center gap-2.5 rounded-[14px] border border-line bg-panel p-2.5">
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand text-[12px] font-semibold text-white">
        {signer.publicKey.toBase58().slice(0, 2).toUpperCase()}
      </span>
      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium text-ink num">{shortAddr(signer.publicKey.toBase58())}</div>
        <div className="truncate text-[11.5px] text-ink-3 num">
          {bal.data ? `${usd(bal.data.usdc, { decimals: 0 }).replace("$", "")} ${COLLATERAL_SYMBOL} · ${bal.data.sol.toFixed(3)} SOL` : signer.kind === "burner" ? `Demo wallet · ${burner.status}` : signer.label}
        </div>
      </div>
    </div>
  );
}

export function ConnectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { setVisible } = useWalletModal();
  const { enableBurner } = useSigner();
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Connect to PRE-HEDGE" description={`Trades settle on Solana ${CLUSTER} through the PREDICT pm-AMM.`}>
      <div className="space-y-3">
        <button
          onClick={() => {
            onOpenChange(false);
            setVisible(true);
          }}
          className="flex w-full items-center gap-3 rounded-[14px] border border-line p-4 text-left hover:border-brand hover:bg-brand-50/40"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-panel-2"><Wallet className="h-5 w-5 text-ink-2" /></span>
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold text-ink">Browser wallet</span>
            <span className="block text-[12px] text-ink-3">Phantom, Solflare or any Wallet Standard wallet. Switch it to Devnet.</span>
          </span>
        </button>
        {CLUSTER === "devnet" && (
          <button
            onClick={() => {
              enableBurner();
              onOpenChange(false);
            }}
            className="flex w-full items-center gap-3 rounded-[14px] border border-line p-4 text-left hover:border-brand hover:bg-brand-50/40"
          >
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-brand-50"><Zap className="h-5 w-5 text-brand" /></span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold text-ink">Instant demo wallet <Pill tone="brand" className="ml-1">1 tap</Pill></span>
              <span className="block text-[12px] text-ink-3">A devnet keypair created in this browser and funded by the PREDICT faucet (1,000 mUSDC). No real value.</span>
            </span>
          </button>
        )}
        <Notice tone="neutral">
          PRE-HEDGE never sees your private keys and never signs without your approval. The demo wallet keeps a devnet-only key in this browser&apos;s storage.
        </Notice>
      </div>
    </Dialog>
  );
}

function WalletButton() {
  const { signer, burner, disableBurner } = useSigner();
  const wallet = useWallet();
  const bal = useBalances(signer?.publicKey);
  const [open, setOpen] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const qcRefetch = bal.refetch;

  if (!signer)
    return (
      <>
        <Button onClick={() => setOpen(true)} loading={burner.status === "loading" || burner.status === "funding"}>
          <Wallet className="h-4 w-4" />
          <span className="hidden sm:inline">{burner.status === "funding" ? "Funding demo wallet…" : "Connect wallet"}</span>
        </Button>
        <ConnectDialog open={open} onOpenChange={setOpen} />
      </>
    );

  return (
    <div className="relative">
      <Button variant="secondary" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">
        <span className="h-2 w-2 rounded-full bg-gain" />
        <span className="num">{shortAddr(signer.publicKey.toBase58())}</span>
        <ChevronDown className="h-3.5 w-3.5 text-ink-3" />
      </Button>
      {menu && (
        <>
          <button className="fixed inset-0 z-30 cursor-default" aria-label="Close menu" onClick={() => setMenu(false)} />
          <div role="menu" className="absolute right-0 z-40 mt-2 w-72 rounded-[16px] border border-line bg-panel p-2 shadow-[0_16px_40px_-12px_rgba(23,22,26,0.25)]">
            <div className="px-2.5 py-2">
              <div className="text-[11px] uppercase tracking-[0.08em] text-ink-3">{signer.kind === "burner" ? "Demo wallet · devnet" : `${signer.label} · ${CLUSTER}`}</div>
              <div className="mt-1 break-all text-[12px] text-ink num">{signer.publicKey.toBase58()}</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div className="rounded-[10px] bg-panel-2 px-2.5 py-2">
                  <div className="text-[10.5px] text-ink-3">{COLLATERAL_SYMBOL}</div>
                  <div className="text-[14px] font-semibold num">{bal.data ? bal.data.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "…"}</div>
                </div>
                <div className="rounded-[10px] bg-panel-2 px-2.5 py-2">
                  <div className="text-[10.5px] text-ink-3">SOL</div>
                  <div className="text-[14px] font-semibold num">{bal.data ? bal.data.sol.toFixed(4) : "…"}</div>
                </div>
              </div>
              {bal.data && bal.data.sol < 0.005 && (
                <Notice tone="warn" className="mt-2">Low SOL: you need ~0.003 SOL for fees and token-account rent per new market.</Notice>
              )}
            </div>
            <div className="my-1 h-px bg-line" />
            <MenuItem icon={Copy} onClick={() => { navigator.clipboard.writeText(signer.publicKey.toBase58()); setMsg("Address copied"); }}>Copy address</MenuItem>
            {CLUSTER === "devnet" && (
              <MenuItem
                icon={Droplets}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setMsg("Requesting mUSDC…");
                  const r = await requestFaucet(signer.publicKey, signer.kind === "burner" ? "player" : undefined);
                  setMsg(r.message);
                  setBusy(false);
                  setTimeout(() => qcRefetch(), 2500);
                }}
              >
                Get test {COLLATERAL_SYMBOL} (faucet)
              </MenuItem>
            )}
            {signer.kind === "burner" && (
              <MenuItem icon={Copy} onClick={() => { const k = burner.exportKey(); if (k) { navigator.clipboard.writeText(k); setMsg("Devnet secret key copied — never use it for real funds"); } }}>
                Export demo key
              </MenuItem>
            )}
            <MenuItem
              icon={LogOut}
              onClick={() => {
                setMenu(false);
                if (signer.kind === "wallet") wallet.disconnect();
                else disableBurner();
              }}
            >
              Disconnect
            </MenuItem>
            {msg && <div className="px-2.5 pb-1.5 pt-1 text-[11.5px] text-ink-2">{msg}</div>}
          </div>
        </>
      )}
    </div>
  );
}

function MenuItem({ icon: Icon, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: React.ElementType }) {
  return (
    <button role="menuitem" className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] text-ink-2 hover:bg-panel-2 hover:text-ink disabled:opacity-50" {...p}>
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}

function NetworkPill() {
  const net = useNetworkCheck();
  const ok = net.data?.ok;
  return (
    <Pill tone={net.isError || ok === false ? "loss" : "neutral"} dot className="hidden md:inline-flex">
      {net.isError ? "RPC unreachable" : ok === false ? "Wrong cluster" : `Solana ${CLUSTER === "devnet" ? "Devnet" : "Mainnet"} · pm-AMM`}
    </Pill>
  );
}

export function AppShell({ title, subtitle, actions, children }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  const [drawer, setDrawer] = React.useState(false);
  return (
    <div className="min-h-dvh bg-canvas lg:p-4">
      <div className="mx-auto flex max-w-[1480px] lg:h-[calc(100dvh-2rem)] lg:overflow-hidden lg:rounded-[26px] lg:border lg:border-line lg:bg-[#f9f8f6] lg:shadow-[0_30px_80px_-40px_rgba(23,22,26,0.25)]">
        <aside className="hidden w-[260px] shrink-0 overflow-y-auto border-r border-line bg-[#f7f6f3] px-4 py-5 lg:flex lg:flex-col">
          <Logo className="mb-6 px-1" />
          <div className="flex-1">
            <SidebarBody />
          </div>
        </aside>
        <div className="min-w-0 flex-1 lg:overflow-y-auto">
          <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-canvas/90 px-4 py-3.5 backdrop-blur sm:px-6 lg:static lg:border-0 lg:bg-transparent lg:pt-6">
            <button className="rounded-[10px] border border-line bg-panel p-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open navigation">
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[20px] font-semibold tracking-[-0.02em] text-ink sm:text-[24px]">{title}</h1>
              {subtitle && <p className="mt-0.5 hidden truncate text-[12.5px] text-ink-3 sm:block">{subtitle}</p>}
            </div>
            <div className="flex items-center gap-2">
              {actions}
              <NetworkPill />
              <WalletButton />
            </div>
          </header>
          <main className="px-4 pb-10 pt-4 sm:px-6">{children}</main>
        </div>
      </div>

      <DialogPrimitive.Root open={drawer} onOpenChange={setDrawer}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(23,22,26,0.35)] lg:hidden" />
          <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 w-[290px] max-w-[85vw] overflow-y-auto bg-[#f7f6f3] px-4 py-5 shadow-xl lg:hidden">
            <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">PRE-HEDGE sections</DialogPrimitive.Description>
            <div className="mb-6 flex items-center justify-between">
              <Logo />
              <DialogPrimitive.Close className="rounded-[10px] p-1.5 text-ink-3 hover:bg-panel" aria-label="Close navigation">
                <X className="h-4 w-4" />
              </DialogPrimitive.Close>
            </div>
            <SidebarBody onNavigate={() => setDrawer(false)} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
