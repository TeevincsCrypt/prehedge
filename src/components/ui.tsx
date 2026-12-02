"use client";
import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowDownRight, ArrowUpRight, Info, X } from "lucide-react";
import { cn } from "@/lib/format";

/* ---------- Panel ---------- */
export function Panel({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[18px] border border-line bg-panel shadow-panel", className)} {...p} />;
}
export function PanelHeader({
  title,
  subtitle,
  right,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-5", className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[12.5px] text-ink-3">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

/* ---------- Button ---------- */
type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "dark";
export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; loading?: boolean }
>(function Button({ className, variant = "primary", size = "md", loading, disabled, children, ...p }, ref) {
  const v: Record<BtnVariant, string> = {
    primary: "bg-brand text-white hover:bg-brand-600 shadow-[0_6px_16px_-6px_rgba(242,85,44,0.55)]",
    secondary: "bg-panel text-ink border border-line hover:border-line-2 hover:bg-panel-2",
    ghost: "text-ink-2 hover:bg-panel-2 hover:text-ink",
    danger: "bg-loss text-white hover:opacity-90",
    dark: "bg-ink text-white hover:bg-black",
  };
  const s = { sm: "h-8 px-3 text-[12.5px] rounded-[10px]", md: "h-10 px-4 text-[13.5px] rounded-[12px]", lg: "h-12 px-6 text-[15px] rounded-[14px]" };
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        v[variant],
        s[size],
        className,
      )}
      {...p}
    >
      {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  );
});

/* ---------- Pills & badges ---------- */
type Tone = "neutral" | "brand" | "gain" | "loss" | "warn" | "violet" | "dark";
const toneCls: Record<Tone, string> = {
  neutral: "bg-panel-2 text-ink-2 border-line",
  brand: "bg-brand-50 text-brand-600 border-brand-100",
  gain: "bg-gain-50 text-gain border-transparent",
  loss: "bg-loss-50 text-loss border-transparent",
  warn: "bg-warn-50 text-warn border-transparent",
  violet: "bg-violet-50 text-violet border-transparent",
  dark: "bg-ink text-white border-ink",
};
export function Pill({ tone = "neutral", dot, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium", toneCls[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Delta({ value, suffix, invert, className }: { value: number | null; suffix?: string; invert?: boolean; className?: string }) {
  if (value === null || !Number.isFinite(value)) return null;
  const good = invert ? value < 0 : value >= 0;
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium num", good ? "bg-gain-50 text-gain" : "bg-loss-50 text-loss", className)}>
      <Icon className="h-3 w-3" />
      {suffix ?? `${Math.abs(value * 100).toFixed(1)}%`}
    </span>
  );
}

/* ---------- Icon tile ---------- */
export function IconTile({ icon: Icon, tone = "brand", className }: { icon: React.ElementType; tone?: "brand" | "gain" | "loss" | "violet" | "neutral"; className?: string }) {
  const t = { brand: "bg-brand-50 text-brand", gain: "bg-gain-50 text-gain", loss: "bg-loss-50 text-loss", violet: "bg-violet-50 text-violet", neutral: "bg-panel-2 text-ink-2" }[tone];
  return (
    <span className={cn("inline-flex h-8 w-8 items-center justify-center rounded-[10px]", t, className)}>
      <Icon className="h-4 w-4" strokeWidth={2} />
    </span>
  );
}

/* ---------- KPI stat ---------- */
export function Stat({
  icon,
  tone,
  label,
  value,
  foot,
  hint,
  className,
}: {
  icon: React.ElementType;
  tone?: "brand" | "gain" | "loss" | "violet" | "neutral";
  label: React.ReactNode;
  value: React.ReactNode;
  foot?: React.ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 p-5", className)}>
      <div className="flex items-center gap-2.5">
        <IconTile icon={icon} tone={tone} />
        <span className="truncate text-[12.5px] text-ink-3">{label}</span>
        {hint && <Hint text={hint} />}
      </div>
      <div className="mt-3 truncate text-[26px] font-semibold tracking-[-0.02em] text-ink num">{value}</div>
      {foot && <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-3">{foot}</div>}
    </div>
  );
}

/* ---------- Tooltip ---------- */
export function Hint({ text, className }: { text: React.ReactNode; className?: string }) {
  return (
    <TooltipPrimitive.Root delayDuration={150}>
      <TooltipPrimitive.Trigger asChild>
        <button type="button" aria-label="More info" className={cn("text-ink-3 hover:text-ink-2", className)}>
          <Info className="h-3.5 w-3.5" />
        </button>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content sideOffset={6} className="z-[100] max-w-[280px] rounded-[10px] bg-ink px-3 py-2 text-[12px] leading-relaxed text-white shadow-lg">
          {text}
          <TooltipPrimitive.Arrow className="fill-ink" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
export const TooltipProvider = TooltipPrimitive.Provider;

/* ---------- Inputs ---------- */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { prefix?: string; suffix?: string }>(
  function Input({ className, prefix, suffix, ...p }, ref) {
    return (
      <div className={cn("flex h-10 items-center rounded-[12px] border border-line bg-panel px-3 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand-100", className)}>
        {prefix && <span className="mr-1.5 text-[13px] text-ink-3">{prefix}</span>}
        <input ref={ref} className="h-full w-full min-w-0 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3 num" {...p} />
        {suffix && <span className="ml-1.5 whitespace-nowrap text-[12.5px] text-ink-3">{suffix}</span>}
      </div>
    );
  },
);

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2">
        {label}
        {hint && <Hint text={hint} />}
      </span>
      {children}
      {error && <span className="mt-1 block text-[12px] text-loss">{error}</span>}
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; tone?: "gain" | "loss" | "brand" }[];
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" className={cn("inline-flex rounded-[12px] border border-line bg-panel-2 p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        const activeTone = o.tone === "gain" ? "bg-gain text-white" : o.tone === "loss" ? "bg-loss text-white" : o.tone === "brand" ? "bg-brand text-white" : "bg-panel text-ink shadow-sm";
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 whitespace-nowrap rounded-[9px] font-medium transition-colors",
              size === "sm" ? "px-2.5 py-1 text-[12px]" : "px-3.5 py-1.5 text-[13px]",
              active ? activeTone : "text-ink-3 hover:text-ink-2",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Progress ---------- */
export function Progress({ value, tone = "brand", className }: { value: number; tone?: "brand" | "gain" | "loss" | "violet" | "warn"; className?: string }) {
  const bg = { brand: "bg-brand", gain: "bg-gain", loss: "bg-loss", violet: "bg-violet", warn: "bg-warn" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-[#f0eeea]", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", bg)} style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

/* ---------- Gauge ---------- */
export function Gauge({ value, label, sub, size = 168 }: { value: number | null; label: string; sub?: React.ReactNode; size?: number }) {
  const v = value === null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(1, value));
  const r = size / 2 - 12;
  const cx = size / 2;
  const cy = size / 2;
  const len = Math.PI * r;
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size / 2 + 14} viewBox={`0 0 ${size} ${size / 2 + 14}`} role="img" aria-label={`${label}: ${value === null ? "n/a" : Math.round(v * 100) + "%"}`}>
        <path d={arc} fill="none" stroke="#efece7" strokeWidth={14} strokeLinecap="round" />
        {v > 0.005 && <path d={arc} fill="none" stroke="var(--brand)" strokeWidth={14} strokeLinecap="round" strokeDasharray={`${len * v} ${len}`} />}
      </svg>
      <div className="-mt-12 text-center">
        <div className="text-[28px] font-semibold tracking-[-0.02em] text-ink num">{value === null ? "—" : `${Math.round(v * 100)}%`}</div>
        <div className="text-[12px] text-ink-3">{label}</div>
      </div>
      {sub && <div className="mt-3 text-center text-[11.5px] text-ink-3">{sub}</div>}
    </div>
  );
}

/* ---------- Skeleton / empty ---------- */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-[10px] bg-[#efede9]", className)} />;
}

export function Empty({ icon: Icon, title, body, action, className }: { icon: React.ElementType; title: string; body?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-10 text-center", className)}>
      <IconTile icon={Icon} tone="neutral" className="h-11 w-11 rounded-[14px]" />
      <div className="mt-3 text-[14px] font-semibold text-ink">{title}</div>
      {body && <div className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-ink-3">{body}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "warn", icon: Icon = Info, children, className }: { tone?: "warn" | "loss" | "neutral" | "brand" | "gain"; icon?: React.ElementType; children: React.ReactNode; className?: string }) {
  const t = { warn: "bg-warn-50 text-[#7a5212]", loss: "bg-loss-50 text-loss", neutral: "bg-panel-2 text-ink-2 border border-line", brand: "bg-brand-50 text-brand-600", gain: "bg-gain-50 text-gain" }[tone];
  return (
    <div className={cn("flex gap-2.5 rounded-[12px] px-3.5 py-2.5 text-[12.5px] leading-relaxed", t, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/* ---------- Dialog ---------- */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(23,22,26,0.35)] backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] border border-line bg-panel shadow-[0_24px_64px_-16px_rgba(23,22,26,0.3)] focus:outline-none",
            wide ? "max-w-[880px]" : "max-w-[520px]",
          )}
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-panel/95 px-5 py-4 backdrop-blur">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 text-[12.5px] text-ink-3">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">Dialog</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="rounded-[10px] p-1.5 text-ink-3 hover:bg-panel-2 hover:text-ink" aria-label="Close">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="p-5">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ---------- Table helpers ---------- */
export function Th({ className, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn("whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3", className)} {...p} />;
}
export function Td({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("whitespace-nowrap px-4 py-3 text-[13px] text-ink", className)} {...p} />;
}

export function AssetMark({ asset, size = 28 }: { asset: string; size?: number }) {
  const c: Record<string, string> = { SOL: "#7c5cff", BTC: "#f2a33a", ETH: "#5a6bd8" };
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[9px] font-semibold text-white"
      style={{ width: size, height: size, background: c[asset] ?? "#9a968f", fontSize: size * 0.36 }}
      aria-hidden
    >
      {asset.slice(0, 1)}
    </span>
  );
}
