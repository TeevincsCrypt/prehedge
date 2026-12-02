import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function usd(n: number | null | undefined, opts: { decimals?: number; sign?: boolean; compact?: boolean } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const { decimals = 2, sign = false, compact = false } = opts;
  const abs = Math.abs(n);
  const body = compact && abs >= 10_000
    ? abs.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 })
    : abs.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const isZero = Number(body.replace(/[^\d]/g, "")) === 0;
  const s = isZero ? "" : n < 0 ? "−" : sign && n > 0 ? "+" : "";
  return `${s}$${body}`;
}

export function price(n: number | null | undefined, asset?: string): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const d = asset === "BTC" || n >= 10_000 ? 0 : n >= 1000 ? 1 : 2;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

export function num(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function pct(n: number | null | undefined, decimals = 1, sign = false): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const v = n * 100;
  const s = v < 0 ? "−" : sign && v > 0 ? "+" : "";
  return `${s}${Math.abs(v).toFixed(decimals)}%`;
}

export function shortAddr(a: string, n = 4): string {
  return a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a;
}

export function timeLeft(endTs: number, now = Date.now() / 1000): string {
  const s = Math.floor(endTs - now);
  if (s <= 0) return "Expired";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function utcDate(ts: number): string {
  return new Date(ts * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }) + " UTC";
}

export function ago(ts: number, now = Date.now() / 1000): string {
  const s = Math.max(0, Math.round(now - ts));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
