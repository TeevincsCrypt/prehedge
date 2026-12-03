"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Activity,
  CandlestickChart,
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
import { cn, price, shortAddr, ago } from "@/lib/format";
import { requestFaucet, useSigner } from "@/components/providers";
import { useBalances, useNetworkCheck, usePrices } from "@/lib/hooks";
import { Button, Dialog, Notice, Pill } from "@/components/ui";
import { CLUSTER, COLLATERAL_SYMBOL, IS_MAINNET } from "@/lib/config";
import { useAppStore } from "@/lib/store";

export const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/trade", label: "Trade", icon: CandlestickChart },
  { href: "/app/exposure", label: "Exposure", icon: Activity },
  { href: "/app/markets", label: "Markets", icon: Store },
  { href: "/app/simulator", label: "Simulator", icon: SlidersHorizontal },
  { href: "/app/protection", label: "Protection", icon: ShieldCheck },
  { href: "/app/activity", label: "Activity", icon: History },
] as const;

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={cn("flex shrink-0 items-center gap-2.5", className)} aria-label="PRE-HEDGE home">
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG mark, no optimisation needed */}
      <img src="/logo.svg" alt="" width={46} height={32} className="h-8 w-auto drop-shadow-[0_6px_10px_rgba(242,85,44,0.28)]" />
      {!compact && <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink">PRE-HEDGE</span>}
    </Link>
  );
}

function useIsActive() {
  const path = usePathname();
  return (href: string) => (href === "/app" ? path === "/app" : path.startsWith(href));
}

/* ---------------- top navigation ---------------- */

function NavLinks() {
  const isActive = useIsActive();
  const positions = useAppStore((s) => s.positions.length);
  return (
    <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
      {NAV.map((n) => {
        const active = isActive(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium transition-all xl:px-3.5 xl:text-[13.5px]",
              active ? "glass-brand" : "text-ink-2 hover:bg-white/60 hover:text-ink hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]",
            )}
          >
            <n.icon className="hidden h-[15px] w-[15px] xl:block" />
            {n.label}
            {n.href === "/app/exposure" && positions > 0 && (
              <span className={cn("rounded-md px-1.5 text-[11px] num", active ? "bg-white/20" : "bg-brand-50 text-brand-600")}>{positions}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function NavSearch({ className, onDone }: { className?: string; onDone?: () => void }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/app/markets${q ? `?q=${encodeURIComponent(q)}` : ""}`);
        onDone?.();
      }}
      className={cn("glass-soft flex h-9 items-center gap-2 rounded-full px-3.5 text-ink-3 focus-within:border-brand focus-within:bg-white/75", className)}
    >
      <Search className="h-4 w-4 shrink-0" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search hedge markets" className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3" />
    </form>
  );
}

export function PriceTicker({ className }: { className?: string }) {
  const { prices, isLoading } = usePrices();
  return (
    <div className={cn("glass-soft flex items-center gap-1 rounded-full px-1.5 py-1", className)} aria-label="Live oracle prices">
      <span className="flex items-center gap-1.5 px-2 text-[11px] font-medium text-ink-3" title="Read on-chain from Pyth price accounts, or Jupiter's oracle when it is fresher">
        <span className="ph-live-dot h-1.5 w-1.5 rounded-full bg-gain" /> Live
      </span>
      {(["SOL", "BTC", "ETH"] as const).map((a) => {
        const p = prices[a];
        return (
          <span key={a} className="flex items-center gap-1.5 rounded-full px-2 py-1 text-[12.5px] hover:bg-white/60" title={p ? `${p.source === "jupiter" ? "Jupiter oracle (Doves)" : "Pyth"} · published ${ago(p.publishTime)} on ${p.cluster}` : undefined}>
            <span className="text-ink-3">{a}</span>
            <span className="font-medium text-ink num">{p ? price(p.price, a) : isLoading ? "…" : "n/a"}</span>
            {p?.stale && <span className="rounded bg-warn-50 px-1 text-[10px] font-medium text-warn">stale</span>}
          </span>
        );
      })}
    </div>
  );
}

function MobileMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const isActive = useIsActive();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(40,24,18,0.16)] backdrop-blur-[6px] lg:hidden" />
        <DialogPrimitive.Content className="glass-strong fixed inset-x-3 top-3 z-50 max-h-[92dvh] overflow-y-auto rounded-[28px] px-4 pb-5 pt-4 lg:hidden">
          <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">PRE-HEDGE sections</DialogPrimitive.Description>
          <div className="mb-4 flex items-center justify-between">
            <Logo />
            <DialogPrimitive.Close className="glass-soft rounded-full p-2 text-ink-2" aria-label="Close navigation">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <NavSearch className="mb-3 h-10" onDone={() => onOpenChange(false)} />
          <nav className="grid grid-cols-2 gap-2" aria-label="Primary">
            {NAV.map((n) => {
              const active = isActive(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  onClick={() => onOpenChange(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[18px] px-3.5 py-3 text-[14px] font-medium",
                    active ? "glass-brand" : "glass-soft text-ink-2",
                  )}
                >
                  <n.icon className="h-4 w-4" />
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <PriceTicker className="mt-3 flex-wrap justify-center" />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function TopNav() {
  const [menu, setMenu] = React.useState(false);
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-5">
      <div className="glass mx-auto flex h-[62px] max-w-[1440px] items-center gap-3 rounded-[26px] pl-3 pr-2.5 sm:pl-4">
        <Logo />
        <div className="mx-1.5 hidden h-6 w-px bg-ink/10 lg:block" />
        <NavLinks />
        <div className="ml-auto flex items-center gap-2">
          <NavSearch className="hidden w-52 2xl:flex" />
          <NetworkPill />
          <WalletButton />
          <button className="glass-soft rounded-full p-2.5 lg:hidden" onClick={() => setMenu(true)} aria-label="Open navigation">
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </div>
      <MobileMenu open={menu} onOpenChange={setMenu} />
    </header>
  );
}

/* ---------------- wallet ---------------- */

export function ConnectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { setVisible } = useWalletModal();
  const { enableBurner } = useSigner();
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Connect to PRE-HEDGE" description={`Trades settle on Solana ${CLUSTER} through the PREDICT pm-AMM.`}>
      <div className="space-y-3">
        <button
          onClick={() => {
            onOpenChange(false);
            // Open the wallet picker only after this dialog has released its scroll lock: the picker
            // snapshots body overflow on open and restores it on close, so opening it mid-close would
            // restore "hidden" and freeze page scrolling.
            const started = performance.now();
            const openWhenUnlocked = () => {
              if (document.body.hasAttribute("data-scroll-locked") && performance.now() - started < 600) requestAnimationFrame(openWhenUnlocked);
              else setVisible(true);
            };
            requestAnimationFrame(openWhenUnlocked);
          }}
          className="glass-soft flex w-full items-center gap-3 rounded-[20px] p-4 text-left hover:bg-white/70"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/70 shadow-[inset_0_1px_0_#fff]"><Wallet className="h-5 w-5 text-ink-2" /></span>
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold text-ink">Browser wallet</span>
            <span className="block text-[12px] text-ink-3">Phantom, Solflare or any Wallet Standard wallet. Make sure it is set to {IS_MAINNET ? "Mainnet" : "Devnet"}.</span>
          </span>
        </button>
        {CLUSTER === "devnet" && (
          <button
            onClick={() => {
              enableBurner();
              onOpenChange(false);
            }}
            className="glass-soft flex w-full items-center gap-3 rounded-[20px] p-4 text-left hover:bg-white/70"
          >
            <span className="glass-brand inline-flex h-10 w-10 items-center justify-center rounded-full"><Zap className="h-5 w-5" /></span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold text-ink">Instant demo wallet <Pill tone="brand" className="ml-1">1 tap</Pill></span>
              <span className="block text-[12px] text-ink-3">A devnet keypair created in this browser and funded by the PREDICT faucet (1,000 mUSDC). No real value.</span>
            </span>
          </button>
        )}
        <Notice tone="neutral">
          PRE-HEDGE never sees your private keys and never signs without your approval.
          {IS_MAINNET ? " Trades use real USDC on Solana mainnet." : " The demo wallet keeps a devnet-only key in this browser\u2019s storage."}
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
  const refetch = bal.refetch;

  if (!signer)
    return (
      <>
        <Button onClick={() => setOpen(true)} loading={burner.status === "loading" || burner.status === "funding"} className="h-9 whitespace-nowrap">
          <Wallet className="h-4 w-4" />
          <span className="hidden sm:inline">{burner.status === "funding" ? "Funding demo wallet…" : "Connect wallet"}</span>
        </Button>
        <ConnectDialog open={open} onOpenChange={setOpen} />
      </>
    );

  return (
    <div className="relative">
      <button
        onClick={() => setMenu((m) => !m)}
        aria-expanded={menu}
        aria-haspopup="menu"
        className="glass-soft flex h-9 items-center gap-2 rounded-full pl-1 pr-3 text-[13px] font-medium hover:bg-white/65"
      >
        <span className="glass-brand inline-flex h-7 w-7 items-center justify-center rounded-full text-[10.5px] font-semibold">
          {signer.publicKey.toBase58().slice(0, 2).toUpperCase()}
        </span>
        {bal.data && <span className="hidden text-ink-2 num md:inline">{bal.data.usdc.toLocaleString("en-US", { maximumFractionDigits: 0 })} {COLLATERAL_SYMBOL}</span>}
        <span className="hidden h-4 w-px bg-line md:block" />
        <span className="num">{shortAddr(signer.publicKey.toBase58())}</span>
        <ChevronDown className="h-3.5 w-3.5 text-ink-3" />
      </button>
      {menu && (
        <>
          <button className="fixed inset-0 z-30 cursor-default" aria-label="Close menu" onClick={() => setMenu(false)} />
          <div role="menu" className="glass-strong absolute right-0 z-40 mt-2.5 w-72 rounded-[22px] p-2">
            <div className="px-2.5 py-2">
              <div className="text-[11px] uppercase tracking-[0.08em] text-ink-3">{signer.kind === "burner" ? "Demo wallet · devnet" : `${signer.label} · ${CLUSTER}`}</div>
              <div className="mt-1 break-all text-[12px] text-ink num">{signer.publicKey.toBase58()}</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div className="glass-soft rounded-[14px] px-2.5 py-2">
                  <div className="text-[10.5px] text-ink-3">{COLLATERAL_SYMBOL}</div>
                  <div className="text-[14px] font-semibold num">{bal.data ? bal.data.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "…"}</div>
                </div>
                <div className="glass-soft rounded-[14px] px-2.5 py-2">
                  <div className="text-[10.5px] text-ink-3">SOL</div>
                  <div className="text-[14px] font-semibold num">{bal.data ? bal.data.sol.toFixed(4) : "…"}</div>
                </div>
              </div>
              {bal.data && bal.data.sol < 0.005 && (
                <Notice tone="warn" className="mt-2">{IS_MAINNET ? "Low SOL: you need a little SOL for network fees, plus ~0.002 SOL of refundable rent for each new outcome-token account." : "Low SOL: fees and token-account rent are sponsored on devnet when available; otherwise you need ~0.003 SOL per new market."}</Notice>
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
                  setTimeout(() => refetch(), 2500);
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
    <button role="menuitem" className="flex w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-left text-[13px] text-ink-2 hover:bg-white/70 hover:text-ink disabled:opacity-50" {...p}>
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
      {net.isError ? "RPC unreachable" : ok === false ? "Wrong cluster" : CLUSTER === "devnet" ? "Devnet" : "Mainnet"}
    </Pill>
  );
}

/* ---------------- page shell ---------------- */

export function AppShell({ title, subtitle, actions, children }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <TopNav />
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
        <div className="flex flex-wrap items-end gap-3 pb-4 pt-6 sm:pt-8">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[24px] font-semibold tracking-[-0.025em] text-ink sm:text-[28px]">{title}</h1>
            {subtitle && <p className="mt-1 text-[13px] text-ink-3">{subtitle}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PriceTicker className="hidden md:flex" />
            {actions}
          </div>
        </div>
        <main className="pb-12">{children}</main>
      </div>
    </div>
  );
}
