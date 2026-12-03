"use client";
import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowDownRight, ArrowUpRight, Info, X } from "lucide-react";
import { cn } from "@/lib/format";

/* ---------- Panel ---------- */
export function Panel({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("glass rounded-[22px]", className)} {...p} />;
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
    primary: "glass-brand",
    secondary: "glass-soft text-ink hover:bg-white/65",
    ghost: "text-ink-2 hover:bg-white/50 hover:text-ink",
    danger: "bg-loss text-white hover:opacity-90",
    dark: "glass-dark hover:brightness-110",
  };
  const s = { sm: "h-8 px-3.5 text-[12.5px] rounded-full", md: "h-10 px-4.5 text-[13.5px] rounded-full", lg: "h-12 px-6 text-[15px] rounded-full" };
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
  neutral: "bg-white/55 text-ink-2 border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-sm",
  brand: "bg-brand-50/80 text-brand-600 border-brand-100/80 backdrop-blur-sm",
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
  const t = { brand: "bg-brand-50/90 text-brand", gain: "bg-gain-50/90 text-gain", loss: "bg-loss-50/90 text-loss", violet: "bg-violet-50/90 text-violet", neutral: "bg-white/60 text-ink-2" }[tone];
  return (
    <span className={cn("inline-flex h-8 w-8 items-center justify-center rounded-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(60,30,20,0.06)]", t, className)}>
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
      <div className={cn("flex h-10 items-center rounded-[14px] border border-white/80 bg-white/55 px-3 shadow-[inset_0_1px_2px_rgba(60,30,20,0.08)] backdrop-blur-md focus-within:border-brand focus-within:bg-white/80 focus-within:ring-2 focus-within:ring-brand-100", className)}>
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
    <div role="radiogroup" className={cn("glass-soft inline-flex rounded-full p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        const activeTone = o.tone === "gain" ? "bg-gain text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]" : o.tone === "loss" ? "bg-loss text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]" : o.tone === "brand" ? "glass-brand" : "glass-lens text-ink";
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 whitespace-nowrap rounded-full font-medium transition-all",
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
  const bg = { brand: "glass-brand", gain: "bg-gain", loss: "bg-loss", violet: "bg-violet", warn: "bg-warn" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-white/60 shadow-[inset_0_1px_2px_rgba(60,30,20,0.12)]", className)}>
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
        <path d={arc} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={14} strokeLinecap="round" />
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
  return <div className={cn("animate-pulse rounded-[12px] bg-white/50", className)} />;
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
  const t = { warn: "bg-warn-50/85 text-[#7a5212] backdrop-blur-md", loss: "bg-loss-50/85 text-loss backdrop-blur-md", neutral: "glass-soft text-ink-2", brand: "bg-brand-50/85 text-brand-600 backdrop-blur-md", gain: "bg-gain-50/85 text-gain backdrop-blur-md" }[tone];
  return (
    <div className={cn("flex gap-2.5 rounded-[16px] px-3.5 py-2.5 text-[12.5px] leading-relaxed", t, className)}>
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
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(40,24,18,0.18)] backdrop-blur-[6px]" />
        <DialogPrimitive.Content
          className={cn(
            "glass-strong fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[28px] focus:outline-none",
            wide ? "max-w-[880px]" : "max-w-[520px]",
          )}
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/70 bg-white/55 px-5 py-4 backdrop-blur-xl">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 text-[12.5px] text-ink-3">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">Dialog</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="glass-soft rounded-full p-1.5 text-ink-3 hover:text-ink" aria-label="Close">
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

/** Token icon: the asset's own logo in the usual circular token style (SOL, BTC, ETH). */
export function AssetMark({ asset, size = 28 }: { asset: string; size?: number }) {
  const gid = React.useId().replace(/:/g, "");
  const common = { width: size, height: size, viewBox: "0 0 32 32", className: "shrink-0 drop-shadow-[0_2px_4px_rgba(23,22,26,0.18)]", "aria-hidden": true } as const;
  if (asset === "SOL")
    return (
      <svg {...common}>
        <defs>
          <linearGradient id={`sol-${gid}`} x1="360.9" y1="-37.5" x2="141.2" y2="383.2" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#00FFA3" />
            <stop offset="1" stopColor="#DC1FFF" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="16" fill="#0b0b0f" />
        <g transform="translate(7 8.95) scale(0.04526)" fill={`url(#sol-${gid})`}>
          <path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z" />
          <path d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z" />
          <path d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z" />
        </g>
      </svg>
    );
  if (asset === "BTC")
    return (
      <svg {...common}>
        <circle cx="16" cy="16" r="16" fill="#F7931A" />
        <path
          fill="#fff"
          d="M23.189 14.02c.314-2.096-1.283-3.223-3.465-3.975l.708-2.84-1.728-.43-.69 2.765c-.454-.114-.92-.22-1.385-.326l.695-2.783L15.596 6l-.708 2.839c-.376-.086-.746-.17-1.104-.26l.002-.009-2.384-.595-.46 1.846s1.283.294 1.256.312c.7.175.826.638.805 1.006l-.806 3.235c.048.012.11.03.18.057l-.183-.045-1.13 4.532c-.086.212-.303.531-.793.41.018.025-1.256-.313-1.256-.313l-.858 1.978 2.25.561c.418.105.828.215 1.231.318l-.715 2.872 1.727.43.708-2.84c.472.127.93.245 1.378.357l-.706 2.828 1.728.43.715-2.866c2.948.558 5.164.333 6.097-2.333.752-2.146-.037-3.385-1.588-4.192 1.13-.26 1.98-1.003 2.207-2.538zm-3.95 5.538c-.533 2.147-4.148.986-5.32.695l.95-3.805c1.172.293 4.929.872 4.37 3.11zm.535-5.569c-.487 1.953-3.495.96-4.47.717l.86-3.45c.975.243 4.118.696 3.61 2.733z"
        />
      </svg>
    );
  if (asset === "ETH")
    return (
      <svg {...common}>
        <circle cx="16" cy="16" r="16" fill="#627EEA" />
        <g fill="#fff">
          <path fillOpacity=".602" d="M16.498 4v8.87l7.497 3.35z" />
          <path d="M16.498 4L9 16.22l7.498-3.35z" />
          <path fillOpacity=".602" d="M16.498 21.968v6.027L24 17.616z" />
          <path d="M16.498 27.995v-6.028L9 17.616z" />
          <path fillOpacity=".2" d="M16.498 20.573l7.497-4.353-7.497-3.348z" />
          <path fillOpacity=".602" d="M9 16.22l7.498 4.353v-7.701z" />
        </g>
      </svg>
    );
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-ink-3 font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {asset.slice(0, 1)}
    </span>
  );
}
