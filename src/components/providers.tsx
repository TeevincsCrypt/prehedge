"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConnectionProvider, WalletProvider, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { CLUSTER, COLLATERAL_MINT, PM_AMM_FAUCET_URL, browserRpcEndpoint } from "@/lib/config";
import { TooltipProvider } from "@/components/ui";
import { useAppStore } from "@/lib/store";
import "@solana/wallet-adapter-react-ui/styles.css";

/* ------------------------------------------------------------------ */
/* Signer abstraction: a browser wallet (Phantom/Solflare/…) or a     */
/* devnet-only burner keypair (the pattern recommended by PREDICT).   */
/* ------------------------------------------------------------------ */

export type SignerKind = "wallet" | "burner";
export interface AppSigner {
  kind: SignerKind;
  publicKey: PublicKey;
  label: string;
  signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) => Promise<T>;
}

interface SignerCtx {
  signer: AppSigner | null;
  burner: { publicKey: PublicKey | null; status: "off" | "loading" | "funding" | "ready" | "error"; error: string | null; exportKey: () => string | null; reset: () => void };
  enableBurner: () => void;
  disableBurner: () => void;
}

const Ctx = React.createContext<SignerCtx | null>(null);
const BURNER_KEY = "prehedge-burner";

function loadOrCreateBurner(): Keypair {
  const saved = localStorage.getItem(BURNER_KEY);
  if (saved) {
    try {
      return Keypair.fromSecretKey(bs58.decode(saved));
    } catch {
      /* corrupted: replace */
    }
  }
  const kp = Keypair.generate();
  localStorage.setItem(BURNER_KEY, bs58.encode(kp.secretKey));
  return kp;
}

/** Ask the PREDICT devnet faucet for mUSDC (+ a little SOL for fees). Never throws. */
export async function requestFaucet(owner: PublicKey, role?: "player"): Promise<{ ok: boolean; signature?: string; message: string }> {
  if (CLUSTER !== "devnet") return { ok: false, message: "Faucet is devnet-only." };
  try {
    const res = await fetch(PM_AMM_FAUCET_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(role ? { wallet: owner.toBase58(), role } : { wallet: owner.toBase58() }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const retry = res.headers.get("Retry-After");
      return { ok: false, message: `${body.error ?? `Faucet error ${res.status}`}${retry ? ` (retry in ${Math.ceil(Number(retry) / 60)} min)` : ""}` };
    }
    return { ok: true, signature: body.signature, message: `Received ${body.amount ?? 1000} mUSDC${body.sol ? ` + ${body.sol} SOL` : ""}` };
  } catch (e) {
    return { ok: false, message: `Faucet unreachable (${e instanceof Error ? e.message : String(e)})` };
  }
}

function SignerProvider({ children }: { children: React.ReactNode }) {
  const wallet = useWallet();
  const { connection } = useConnection();
  const burnerEnabled = useAppStore((s) => s.burnerEnabled);
  const setBurnerEnabled = useAppStore((s) => s.setBurnerEnabled);
  const [kp, setKp] = React.useState<Keypair | null>(null);
  const [status, setStatus] = React.useState<SignerCtx["burner"]["status"]>("off");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!burnerEnabled || CLUSTER !== "devnet") {
      setKp(null);
      setStatus("off");
      return;
    }
    setStatus("loading");
    setKp(loadOrCreateBurner());
  }, [burnerEnabled]);

  // Fund the burner once if it is empty (faucet: 1,000 mUSDC + 0.02 SOL as a "player").
  React.useEffect(() => {
    if (!kp) return;
    let cancelled = false;
    (async () => {
      try {
        const lamports = await connection.getBalance(kp.publicKey);
        if (lamports >= 3_000_000) {
          if (!cancelled) setStatus("ready");
          return;
        }
        setStatus("funding");
        const r = await requestFaucet(kp.publicKey, "player");
        if (r.ok && r.signature) await connection.confirmTransaction(r.signature, "confirmed").catch(() => undefined);
        if (cancelled) return;
        // A demo wallet that already holds test collateral is usable even when the faucet says
        // "come back later" (fees can be sponsored, or the trade dialog explains the missing SOL).
        const hasCollateral = !r.ok
          ? await connection
              .getTokenAccountBalance(getAssociatedTokenAddressSync(COLLATERAL_MINT, kp.publicKey))
              .then((b) => Number(b.value.amount) > 0)
              .catch(() => false)
          : false;
        if (cancelled) return;
        if (!r.ok && lamports === 0 && !hasCollateral) {
          setError(r.message);
          setStatus("error");
        } else {
          setError(null);
          setStatus("ready");
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setStatus("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kp, connection]);

  const burnerPk = React.useMemo(() => kp?.publicKey ?? null, [kp]);

  const signer: AppSigner | null = React.useMemo(() => {
    if (wallet.connected && wallet.publicKey && wallet.signTransaction) {
      const sign = wallet.signTransaction;
      return { kind: "wallet", publicKey: wallet.publicKey, label: wallet.wallet?.adapter.name ?? "Wallet", signTransaction: (tx) => sign(tx) };
    }
    if (kp && burnerPk && (status === "ready" || status === "funding")) {
      return {
        kind: "burner",
        publicKey: burnerPk,
        label: "Demo wallet (devnet)",
        signTransaction: async (tx) => {
          if (tx instanceof VersionedTransaction) tx.sign([kp]);
          else tx.partialSign(kp);
          return tx;
        },
      };
    }
    return null;
  }, [wallet.connected, wallet.publicKey, wallet.signTransaction, wallet.wallet, kp, burnerPk, status]);

  const value: SignerCtx = {
    signer,
    burner: {
      publicKey: burnerPk,
      status,
      error,
      exportKey: () => localStorage.getItem(BURNER_KEY),
      reset: () => {
        localStorage.removeItem(BURNER_KEY);
        setKp(loadOrCreateBurner());
      },
    },
    enableBurner: () => setBurnerEnabled(true),
    disableBurner: () => setBurnerEnabled(false),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSigner() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("useSigner outside provider");
  return c;
}

/**
 * Safety net for page scrolling. Two modal systems lock body scroll here (Radix dialogs and the
 * wallet-adapter picker); if one restores a lock the other left behind, the page stops scrolling.
 * Whenever body gets an inline `overflow: hidden` while no modal is actually open, clear it.
 */
function ScrollLockGuard() {
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const body = document.body;
        const modalOpen =
          body.hasAttribute("data-scroll-locked") || !!document.querySelector(".wallet-adapter-modal, [role='dialog']");
        if (!modalOpen && body.style.overflow === "hidden") body.style.overflow = "";
      }, 250);
    };
    const obs = new MutationObserver(check);
    obs.observe(document.body, { attributes: true, attributeFilter: ["style", "data-scroll-locked"], childList: true });
    check();
    return () => {
      obs.disconnect();
      clearTimeout(timer);
    };
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 2, staleTime: 10_000 } },
      }),
  );
  const wallets = React.useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  const [endpoint] = React.useState(browserRpcEndpoint);
  return (
    <QueryClientProvider client={qc}>
      <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed" }}>
        <WalletProvider wallets={wallets} autoConnect>
          <WalletModalProvider>
            <ScrollLockGuard />
            <SignerProvider>
              <TooltipProvider>{children}</TooltipProvider>
            </SignerProvider>
          </WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </QueryClientProvider>
  );
}
