/**
 * Jupiter Perpetuals (mainnet-beta) — the perp venue PRE-HEDGE trades on.
 *
 * Everything here was verified against live mainnet state on 2026-12-03:
 *  - program PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu, IDL read from its on-chain IDL account
 *    (trimmed copy in jupiter-idl.json);
 *  - Perpetuals PDA ["perpetuals"], the single JLP pool, and the custody accounts below (decoded,
 *    mints and Pyth feeds checked);
 *  - Position PDA ["position", owner, pool, custody, collateralCustody, side(1 long / 2 short)] and
 *    PositionRequest PDA ["position_request", position, counter u64 LE, change(1 increase / 2 decrease)]
 *    reproduce the addresses used by real transactions;
 *  - user-signed market requests (createIncrease/DecreasePositionMarketRequest) are executed by
 *    Jupiter's keepers within ~1 s (traced on real requests, including a USDC-funded BTC long);
 *  - borrow fees: cumulative rate (1e9 precision) on the collateral custody, from a jump-rate curve
 *    in annual bps; reproduces a live position's accrued fee.
 *
 * The program publishes no TypeScript SDK; instructions are built from its IDL.
 */
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { BorshCodec, type IdlTypeDef } from "./borsh";
import idlJson from "./jupiter-idl.json";
import { PYTH_FEEDS } from "@/lib/pyth";
import type { Asset } from "@/lib/markets/parse";

export const JUP_PERPS_PROGRAM_ID = new PublicKey("PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu");
export const JUP_PERPETUALS = new PublicKey("H4ND9aYttUVLFmNypZqLjZ52FYiGvdEB45GmwNoKEjTj");
export const JUP_POOL = new PublicKey("5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq");
export const JUP_EVENT_AUTHORITY = new PublicKey("37hJBDnntwqhGbK7L6M1bLyvccj4u55CCUiLPdYkiqBN");
/** Jupiter's "Doves" oracle program; its Ag price accounts are what the perps program prices with. */
export const DOVES_PROGRAM_ID = new PublicKey("DoVEsk76QybCEHQGzkvYPWLQu9gzNoZZZt3TPiL597e");

export type CollateralSymbol = "USDC" | "USDT";
export interface CustodyRef {
  custody: PublicKey;
  mint: PublicKey;
  decimals: number;
  /** Doves Ag price account (fresh, sub-second) */
  dovesAg: PublicKey;
}

export const JUP_CUSTODIES: Record<Asset | CollateralSymbol, CustodyRef> = {
  SOL: { custody: new PublicKey("7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz"), mint: new PublicKey("So11111111111111111111111111111111111111112"), decimals: 9, dovesAg: new PublicKey("FYq2BWQ1V5P1WFBqr3qB2Kb5yHVvSv7upzKodgQE5zXh") },
  ETH: { custody: new PublicKey("AQCGyheWPLeo6Qp9WpYS9m3Qj479t7R636N9ey1rEjEn"), mint: new PublicKey("7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs"), decimals: 8, dovesAg: new PublicKey("AFZnHPzy4mvVCffrVwhewHbFc93uTHvDSFrVH7GtfXF1") },
  BTC: { custody: new PublicKey("5Pv3gM9JrFFH883SWAhvJC9RPYmo8UNxuFtv5bMMALkm"), mint: new PublicKey("3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh"), decimals: 8, dovesAg: new PublicKey("hUqAT1KQ7eW1i6Csp9CXYtpPfSAvi835V7wKi5fRfmC") },
  USDC: { custody: new PublicKey("G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa"), mint: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), decimals: 6, dovesAg: new PublicKey("6Jp2xZUTWdDD2ZyUPRzeMdc6AFQ5K3pFgZxk2EijfjnM") },
  USDT: { custody: new PublicKey("4vkNeXiYEUizLdrpdPS1eC2mccyM4NUPRtERrk6ZETkk"), mint: new PublicKey("Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"), decimals: 6, dovesAg: new PublicKey("Fgc93D641F8N2d1xLjQ4jmShuD3GE3BsCXA56KBQbF5u") },
};
export const PERP_ASSETS: Asset[] = ["SOL", "ETH", "BTC"];
export const USDC_MINT = JUP_CUSTODIES.USDC.mint;

const DISC = {
  Position: "aabc8fe47a40f7d0",
  PositionRequest: "0c26fac72e9a20d8",
  Pool: "f19a6d0411b16dbc",
  Custody: "01b830515d833f91",
  createIncreasePositionMarketRequest: "b855c71869ab9c38",
  createDecreasePositionMarketRequest: "4ac6c356c163014f",
} as const;
const DOVES_AG_DISC = "70f98bd9d7d0f936";

const codec = new BorshCodec(idlJson.types as unknown as IdlTypeDef[]);
const USD = 1e6; // Jupiter stores USD amounts and prices with 6 decimals
const RATE_POWER = 1e9; // cumulative interest precision
const BPS_POWER = 1e4;
const SECONDS_PER_YEAR = 365 * 24 * 3600;

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const hasDisc = (data: Uint8Array, hex: string) => data.length >= 8 && toHex(data.subarray(0, 8)) === hex;
const pk = (b: unknown) => new PublicKey(b as Uint8Array).toBase58();
const num = (v: unknown) => Number(v as bigint);

/* ------------------------------------------------------------------ accounts */

export type PerpSide = "long" | "short";

export interface JupPosition {
  owner: string;
  pool: string;
  custody: string;
  collateralCustody: string;
  side: PerpSide;
  openTime: number;
  updateTime: number;
  /** Average entry price, USD */
  entryPrice: number;
  sizeUsd: number;
  collateralUsd: number;
  realisedPnlUsd: number;
  cumulativeInterestSnapshot: bigint;
}

export function decodePosition(data: Uint8Array): JupPosition | null {
  if (!hasDisc(data, DISC.Position)) return null;
  const p = codec.decode({ defined: "Position" }, data, 8).value as Record<string, unknown>;
  return {
    owner: pk(p.owner),
    pool: pk(p.pool),
    custody: pk(p.custody),
    collateralCustody: pk(p.collateralCustody),
    side: p.side === "Long" ? "long" : "short",
    openTime: num(p.openTime),
    updateTime: num(p.updateTime),
    entryPrice: num(p.price) / USD,
    sizeUsd: num(p.sizeUsd) / USD,
    collateralUsd: num(p.collateralUsd) / USD,
    realisedPnlUsd: num(p.realisedPnlUsd) / USD,
    cumulativeInterestSnapshot: p.cumulativeInterestSnapshot as bigint,
  };
}

export interface JupCustody {
  mint: string;
  decimals: number;
  isStable: boolean;
  /** Max leverage before liquidation, e.g. 500 (x) */
  maxLeverage: number;
  increaseBps: number;
  decreaseBps: number;
  allowIncrease: boolean;
  allowDecrease: boolean;
  /** token amounts, raw */
  owned: bigint;
  locked: bigint;
  cumulativeInterestRate: bigint;
  lastUpdate: number;
  jump: { minRateBps: number; maxRateBps: number; targetRateBps: number; targetUtilization: number };
  maxPositionSizeUsd: number;
  maxGlobalLongSizesUsd: number;
  maxGlobalShortSizesUsd: number;
  globalShortSizesUsd: number;
  guaranteedUsd: number;
  dovesAgOracle: string;
}

export function decodeCustody(data: Uint8Array): JupCustody | null {
  if (!hasDisc(data, DISC.Custody)) return null;
  const c = codec.decode({ defined: "Custody" }, data, 8).value as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return {
    mint: pk(c.mint),
    decimals: c.decimals,
    isStable: c.isStable,
    maxLeverage: num(c.pricing.maxLeverage) / BPS_POWER,
    increaseBps: num(c.increasePositionBps),
    decreaseBps: num(c.decreasePositionBps),
    allowIncrease: c.permissions.allowIncreasePosition,
    allowDecrease: c.permissions.allowDecreasePosition,
    owned: c.assets.owned,
    locked: c.assets.locked,
    cumulativeInterestRate: c.fundingRateState.cumulativeInterestRate,
    lastUpdate: num(c.fundingRateState.lastUpdate),
    jump: {
      minRateBps: num(c.jumpRateState.minRateBps),
      maxRateBps: num(c.jumpRateState.maxRateBps),
      targetRateBps: num(c.jumpRateState.targetRateBps),
      targetUtilization: num(c.jumpRateState.targetUtilizationRate) / RATE_POWER,
    },
    maxPositionSizeUsd: num(c.maxPositionSizeUsd) / USD,
    maxGlobalLongSizesUsd: num(c.pricing.maxGlobalLongSizes) / USD,
    maxGlobalShortSizesUsd: num(c.pricing.maxGlobalShortSizes) / USD,
    globalShortSizesUsd: num(c.assets.globalShortSizes) / USD,
    guaranteedUsd: num(c.assets.guaranteedUsd) / USD,
    dovesAgOracle: pk(c.dovesAgOracle),
  };
}

export interface JupPoolFees { swapBps: number; taxBps: number; stableSwapBps: number }
export function decodePoolFees(data: Uint8Array): JupPoolFees | null {
  if (!hasDisc(data, DISC.Pool)) return null;
  const p = codec.decode({ defined: "Pool" }, data, 8).value as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { swapBps: num(p.fees.swapBps), taxBps: num(p.fees.taxBps), stableSwapBps: num(p.fees.stableSwapBps) };
}

/** Is there still an open request account (not yet executed / refunded by a keeper)? */
export function isPositionRequest(data: Uint8Array | null | undefined): boolean {
  return !!data && hasDisc(data, DISC.PositionRequest);
}

/**
 * Doves Ag price account (owner DOVES_PROGRAM_ID, 394 bytes). Layout found by decoding the live
 * accounts the custodies reference: Pyth feed id @136, price u64 @168, exponent i8 @176,
 * publish time i64 @177. Validated by discriminator, feed id and exponent.
 */
export function decodeDovesAg(data: Uint8Array, expectedFeedId: string): { price: number; publishTime: number } | null {
  if (data.length < 185 || !hasDisc(data, DOVES_AG_DISC)) return null;
  if (toHex(data.subarray(136, 168)) !== expectedFeedId) return null;
  const v = view(data);
  const expo = v.getInt8(176);
  if (expo > 0 || expo < -12) return null;
  const price = Number(v.getBigUint64(168, true)) * Math.pow(10, expo);
  const publishTime = Number(v.getBigInt64(177, true));
  return price > 0 ? { price, publishTime } : null;
}

export const DOVES_FEED_IDS: Record<Asset | CollateralSymbol, string> = {
  SOL: PYTH_FEEDS.SOL.feedId,
  ETH: PYTH_FEEDS.ETH.feedId,
  BTC: PYTH_FEEDS.BTC.feedId,
  USDC: "eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a",
  USDT: "2b89b9dc8fdf9f34709a5b106b472f0f39bb6ca9ce04b0fd7f2e971688e2e53b",
};

/* ------------------------------------------------------------------ addresses */

export function positionPda(owner: PublicKey, asset: Asset, side: PerpSide, collateral: CollateralSymbol = "USDC"): PublicKey {
  const custody = JUP_CUSTODIES[asset].custody;
  const collateralCustody = side === "long" ? custody : JUP_CUSTODIES[collateral].custody;
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), owner.toBuffer(), JUP_POOL.toBuffer(), custody.toBuffer(), collateralCustody.toBuffer(), Buffer.from([side === "long" ? 1 : 2])],
    JUP_PERPS_PROGRAM_ID,
  )[0];
}

export function positionRequestPda(position: PublicKey, counter: bigint, change: "increase" | "decrease"): PublicKey {
  const c = new Uint8Array(8);
  view(c).setBigUint64(0, counter, true);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position_request"), position.toBuffer(), c, Uint8Array.of(change === "increase" ? 1 : 2)],
    JUP_PERPS_PROGRAM_ID,
  )[0];
}

export function randomCounter(): bigint {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return view(b).getBigUint64(0, true);
}

/* ------------------------------------------------------------------ instructions */

type IxName = "createIncreasePositionMarketRequest" | "createDecreasePositionMarketRequest";

function buildIx(name: IxName, accounts: Record<string, PublicKey>, params: Record<string, unknown>): TransactionInstruction {
  const def = idlJson.instructions.find((i) => i.name === name)!;
  const keys = def.accounts.map((a) => {
    const pubkey = accounts[a.name];
    if (!pubkey) throw new Error(`Missing account ${a.name} for ${name}`);
    return { pubkey, isSigner: a.isSigner, isWritable: a.isMut };
  });
  const data = Buffer.from([...fromHex(DISC[name]), ...codec.encode(def.args[0].type as never, params)]);
  return new TransactionInstruction({ programId: JUP_PERPS_PROGRAM_ID, keys, data });
}

const usdRaw = (usd: number) => BigInt(Math.round(usd * USD));

export interface OpenRequest {
  ix: TransactionInstruction;
  position: PublicKey;
  positionRequest: PublicKey;
  counter: bigint;
}

/**
 * Open (or add to) a position with USDC. Longs: the keeper swaps the USDC into the asset inside the
 * pool (collateral = the asset). Shorts: USDC is the collateral.
 * `priceLimit` is the worst acceptable execution price (max for longs, min for shorts).
 */
export function buildOpenRequest(args: {
  owner: PublicKey;
  asset: Asset;
  side: PerpSide;
  collateralUsdcRaw: bigint;
  sizeUsd: number;
  priceLimit: number;
  /** Long only: minimum asset amount (raw) from the USDC→asset swap. */
  minSwapOutRaw: bigint | null;
  counter?: bigint;
}): OpenRequest {
  const { owner, asset, side } = args;
  const counter = args.counter ?? randomCounter();
  const custody = JUP_CUSTODIES[asset].custody;
  const collateralCustody = side === "long" ? custody : JUP_CUSTODIES.USDC.custody;
  const position = positionPda(owner, asset, side);
  const positionRequest = positionRequestPda(position, counter, "increase");
  const ix = buildIx(
    "createIncreasePositionMarketRequest",
    {
      owner,
      fundingAccount: getAssociatedTokenAddressSync(USDC_MINT, owner),
      perpetuals: JUP_PERPETUALS,
      pool: JUP_POOL,
      position,
      positionRequest,
      positionRequestAta: getAssociatedTokenAddressSync(USDC_MINT, positionRequest, true),
      custody,
      collateralCustody,
      inputMint: USDC_MINT,
      referral: JUP_PERPS_PROGRAM_ID, // "None" for an optional Anchor account
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      eventAuthority: JUP_EVENT_AUTHORITY,
      program: JUP_PERPS_PROGRAM_ID,
    },
    {
      sizeUsdDelta: usdRaw(args.sizeUsd),
      collateralTokenDelta: args.collateralUsdcRaw,
      side: side === "long" ? "Long" : "Short",
      priceSlippage: usdRaw(args.priceLimit),
      jupiterMinimumOut: side === "long" ? args.minSwapOutRaw : null,
      counter,
    },
  );
  return { ix, position, positionRequest, counter };
}

/**
 * Close an entire position; proceeds are paid out in `receive` (USDC by default; the keeper swaps a
 * long's asset collateral into it). `priceLimit` is the worst acceptable price (min for longs, max for shorts).
 */
export function buildCloseRequest(args: {
  owner: PublicKey;
  position: PublicKey;
  asset: Asset;
  side: PerpSide;
  collateral: CollateralSymbol;
  priceLimit: number;
  receive?: CollateralSymbol;
  counter?: bigint;
}): OpenRequest {
  const { owner, position, asset, side } = args;
  const counter = args.counter ?? randomCounter();
  const receiveMint = JUP_CUSTODIES[args.receive ?? "USDC"].mint;
  const custody = JUP_CUSTODIES[asset].custody;
  const collateralCustody = side === "long" ? custody : JUP_CUSTODIES[args.collateral].custody;
  const positionRequest = positionRequestPda(position, counter, "decrease");
  const ix = buildIx(
    "createDecreasePositionMarketRequest",
    {
      owner,
      receivingAccount: getAssociatedTokenAddressSync(receiveMint, owner),
      perpetuals: JUP_PERPETUALS,
      pool: JUP_POOL,
      position,
      positionRequest,
      positionRequestAta: getAssociatedTokenAddressSync(receiveMint, positionRequest, true),
      custody,
      collateralCustody,
      desiredMint: receiveMint,
      referral: JUP_PERPS_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      eventAuthority: JUP_EVENT_AUTHORITY,
      program: JUP_PERPS_PROGRAM_ID,
    },
    {
      collateralUsdDelta: BigInt(0),
      sizeUsdDelta: BigInt(0),
      priceSlippage: usdRaw(args.priceLimit),
      jupiterMinimumOut: null,
      entirePosition: true,
      counter,
    },
  );
  return { ix, position, positionRequest, counter };
}

/* ------------------------------------------------------------------ maths */

/** Annual borrow rate (fraction) from the custody's jump-rate curve at its current utilisation. */
export function borrowRateAnnual(c: JupCustody): number {
  const owned = Number(c.owned);
  const u = owned > 0 ? Number(c.locked) / owned : 0;
  const { minRateBps: lo, targetRateBps: mid, maxRateBps: hi, targetUtilization: t } = c.jump;
  const bps = u <= t ? lo + ((mid - lo) * u) / t : mid + ((hi - mid) * (u - t)) / Math.max(1e-9, 1 - t);
  return bps / BPS_POWER;
}

export function utilization(c: JupCustody): number {
  const owned = Number(c.owned);
  return owned > 0 ? Number(c.locked) / owned : 0;
}

/** Accrued borrow fee in USD, including interest accrued since the custody last updated. */
export function borrowFeeUsd(p: JupPosition, collateralCustody: JupCustody, nowSec: number): number {
  const pending = borrowRateAnnual(collateralCustody) * (Math.max(0, nowSec - collateralCustody.lastUpdate) / SECONDS_PER_YEAR) * RATE_POWER;
  const delta = Number(collateralCustody.cumulativeInterestRate - p.cumulativeInterestSnapshot) + pending;
  return Math.max(0, (delta / RATE_POWER) * p.sizeUsd);
}

export function pnlUsd(p: Pick<JupPosition, "side" | "sizeUsd" | "entryPrice">, mark: number): number {
  if (!(p.entryPrice > 0)) return 0;
  return p.side === "long" ? (p.sizeUsd * (mark - p.entryPrice)) / p.entryPrice : (p.sizeUsd * (p.entryPrice - mark)) / p.entryPrice;
}

/**
 * Price at which the position's remaining collateral (collateral − borrow fee − close fee + PnL)
 * falls to size / maxLeverage, i.e. leverage reaches the custody's max (500x today).
 */
export function liquidationPriceUsd(
  p: Pick<JupPosition, "side" | "sizeUsd" | "entryPrice" | "collateralUsd">,
  opts: { borrowFeeUsd: number; closeFeeBps: number; maxLeverage: number },
): number | null {
  if (!(p.sizeUsd > 0)) return null;
  const buffer = p.collateralUsd - opts.borrowFeeUsd - (p.sizeUsd * opts.closeFeeBps) / BPS_POWER - p.sizeUsd / opts.maxLeverage;
  const move = buffer / p.sizeUsd;
  const price = p.side === "long" ? p.entryPrice * (1 - move) : p.entryPrice * (1 + move);
  return price > 0 ? price : null;
}

export interface PositionView {
  pnl: number;
  borrowFee: number;
  closeFee: number;
  /** collateral + pnl − fees: what closing now would roughly pay out */
  netValue: number;
  leverage: number;
  liquidationPrice: number | null;
}

export function positionView(p: JupPosition, mark: number, collateralCustody: JupCustody, assetCustody: JupCustody, nowSec: number): PositionView {
  const pnl = pnlUsd(p, mark);
  const borrowFee = borrowFeeUsd(p, collateralCustody, nowSec);
  const closeFee = (p.sizeUsd * assetCustody.decreaseBps) / BPS_POWER;
  const equity = p.collateralUsd + pnl - borrowFee;
  return {
    pnl,
    borrowFee,
    closeFee,
    netValue: equity - closeFee,
    leverage: equity > 0 ? p.sizeUsd / equity : Infinity,
    liquidationPrice: liquidationPriceUsd(p, { borrowFeeUsd: borrowFee, closeFeeBps: assetCustody.decreaseBps, maxLeverage: assetCustody.maxLeverage }),
  };
}

export interface OpenQuote {
  sizeUsd: number;
  openFee: number;
  swapFee: number;
  /** collateral the position should start with, after fees */
  collateralAfterFees: number;
  effectiveLeverage: number;
  priceLimit: number;
  minSwapOutRaw: bigint | null;
  liquidationPrice: number | null;
  borrowRateHourly: number;
  /** Pool tokens available to back new size on this side, USD */
  availableUsd: number;
  problems: string[];
}

export const MIN_COLLATERAL_USD = 10;
export const MAX_UI_LEVERAGE = 50;

export function quoteOpen(args: {
  asset: Asset;
  side: PerpSide;
  collateralUsdc: number;
  leverage: number;
  price: number;
  slippageBps: number;
  assetCustody: JupCustody;
  usdcCustody: JupCustody;
  poolFees: JupPoolFees | null;
}): OpenQuote {
  const { side, collateralUsdc, leverage, price, slippageBps, assetCustody: ac, usdcCustody: uc } = args;
  const sizeUsd = collateralUsdc * leverage;
  const openFee = (sizeUsd * ac.increaseBps) / BPS_POWER;
  // Long: the USDC is swapped into the asset inside the pool (base swap fee; the dynamic tax part
  // depends on pool weights and is not modelled, so this is a lower bound).
  const swapFee = side === "long" ? (collateralUsdc * (args.poolFees?.swapBps ?? 10)) / BPS_POWER : 0;
  const collateralAfterFees = collateralUsdc - openFee - swapFee;
  const slip = slippageBps / BPS_POWER;
  const priceLimit = side === "long" ? price * (1 + slip) : price * (1 - slip);
  // Minimum swap output: USDC/price less fees, with 1% headroom on top of the price slippage.
  const minSwapOutRaw =
    side === "long" && price > 0
      ? BigInt(Math.floor(((collateralUsdc - swapFee) / price) * (1 - slip - 0.01) * Math.pow(10, args.assetCustody.decimals)))
      : null;
  const collateralCustody = side === "long" ? ac : uc;
  const liq = liquidationPriceUsd(
    { side, sizeUsd, entryPrice: price, collateralUsd: collateralAfterFees },
    { borrowFeeUsd: 0, closeFeeBps: ac.decreaseBps, maxLeverage: ac.maxLeverage },
  );
  const tokenPrice = side === "long" ? price : 1;
  const availableUsd = Math.max(0, (Number(collateralCustody.owned - collateralCustody.locked) / Math.pow(10, collateralCustody.decimals)) * tokenPrice);
  const problems: string[] = [];
  if (!ac.allowIncrease) problems.push("Jupiter has paused new positions in this market.");
  if (collateralUsdc < MIN_COLLATERAL_USD) problems.push(`Minimum collateral is $${MIN_COLLATERAL_USD}.`);
  if (leverage < 1.1 || leverage > MAX_UI_LEVERAGE) problems.push(`Leverage must be between 1.1x and ${MAX_UI_LEVERAGE}x.`);
  if (sizeUsd > availableUsd) problems.push("Not enough pool liquidity for this size.");
  if (ac.maxPositionSizeUsd > 0 && sizeUsd > ac.maxPositionSizeUsd) problems.push("Above Jupiter's maximum position size.");
  if (collateralAfterFees <= 0) problems.push("Collateral does not cover fees.");
  return {
    sizeUsd,
    openFee,
    swapFee,
    collateralAfterFees,
    effectiveLeverage: collateralAfterFees > 0 ? sizeUsd / collateralAfterFees : Infinity,
    priceLimit,
    minSwapOutRaw,
    liquidationPrice: liq,
    borrowRateHourly: borrowRateAnnual(collateralCustody) / (365 * 24),
    availableUsd,
    problems,
  };
}

/** Accounts to fetch for markets: 5 custodies + 5 Doves prices + the pool. */
export const MARKET_ACCOUNTS: PublicKey[] = [
  ...(["SOL", "ETH", "BTC", "USDC", "USDT"] as const).map((k) => JUP_CUSTODIES[k].custody),
  ...(["SOL", "ETH", "BTC", "USDC", "USDT"] as const).map((k) => JUP_CUSTODIES[k].dovesAg),
  JUP_POOL,
];

/** Every position PDA a wallet can hold through PRE-HEDGE (and USDT-collateral shorts opened elsewhere). */
export function walletPositionPdas(owner: PublicKey): { address: PublicKey; asset: Asset; side: PerpSide; collateral: CollateralSymbol }[] {
  const out: { address: PublicKey; asset: Asset; side: PerpSide; collateral: CollateralSymbol }[] = [];
  for (const asset of PERP_ASSETS) {
    out.push({ address: positionPda(owner, asset, "long"), asset, side: "long", collateral: "USDC" });
    out.push({ address: positionPda(owner, asset, "short", "USDC"), asset, side: "short", collateral: "USDC" });
    out.push({ address: positionPda(owner, asset, "short", "USDT"), asset, side: "short", collateral: "USDT" });
  }
  return out;
}
