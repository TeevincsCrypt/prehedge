import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import fx from "./__fixtures__/jupiter-mainnet.json";
import {
  DOVES_FEED_IDS,
  DOVES_PROGRAM_ID,
  JUP_CUSTODIES,
  JUP_PERPS_PROGRAM_ID,
  buildCloseRequest,
  buildOpenRequest,
  borrowFeeUsd,
  borrowRateAnnual,
  decodeCustody,
  decodeDovesAg,
  decodePoolFees,
  decodePosition,
  liquidationPriceUsd,
  pnlUsd,
  positionPda,
  positionRequestPda,
  quoteOpen,
  type JupCustody,
} from "./jupiter";

const acc = (k: keyof typeof fx.accounts) => Buffer.from(fx.accounts[k].data, "base64");
const custody = (k: "SOL" | "ETH" | "BTC" | "USDC" | "USDT") => decodeCustody(acc(`cust${k}` as keyof typeof fx.accounts)) as JupCustody;

describe("Jupiter Perps accounts (live mainnet fixtures)", () => {
  it("custody constants match the decoded on-chain custodies", () => {
    for (const k of ["SOL", "ETH", "BTC", "USDC", "USDT"] as const) {
      const c = custody(k);
      expect(c).not.toBeNull();
      expect(fx.accounts[`cust${k}`].address).toBe(JUP_CUSTODIES[k].custody.toBase58());
      expect(c.mint).toBe(JUP_CUSTODIES[k].mint.toBase58());
      expect(c.decimals).toBe(JUP_CUSTODIES[k].decimals);
      expect(c.dovesAgOracle).toBe(JUP_CUSTODIES[k].dovesAg.toBase58());
      expect(c.maxLeverage).toBe(500);
    }
    expect(custody("USDC").isStable).toBe(true);
    expect(custody("SOL").increaseBps).toBe(6);
    expect(decodePoolFees(acc("pool"))?.swapBps).toBe(10);
  });

  it("decodes Doves Ag prices and checks the feed id", () => {
    for (const k of ["SOL", "ETH", "BTC", "USDC", "USDT"] as const) {
      const a = fx.accounts[`doves${k}`];
      expect(a.owner).toBe(DOVES_PROGRAM_ID.toBase58());
      const p = decodeDovesAg(Buffer.from(a.data, "base64"), DOVES_FEED_IDS[k]);
      expect(p, k).not.toBeNull();
    }
    expect(decodeDovesAg(acc("dovesSOL"), DOVES_FEED_IDS.SOL)!.price).toBeGreaterThan(60);
    expect(decodeDovesAg(acc("dovesUSDC"), DOVES_FEED_IDS.USDC)!.price).toBeCloseTo(1, 1);
    expect(decodeDovesAg(acc("dovesSOL"), DOVES_FEED_IDS.BTC)).toBeNull(); // wrong feed rejected
  });

  it("decodes a live position and re-derives its address", () => {
    const p = decodePosition(acc("posBtcLong"))!;
    expect(p.side).toBe("long");
    expect(p.custody).toBe(JUP_CUSTODIES.BTC.custody.toBase58());
    expect(p.entryPrice).toBeGreaterThan(50_000);
    expect(positionPda(new PublicKey(p.owner), "BTC", "long").toBase58()).toBe(fx.accounts.posBtcLong.address);
    expect(decodePosition(acc("pool"))).toBeNull();
  });

  it("borrow fee follows the custody's cumulative rate", () => {
    const p = decodePosition(acc("posBtcLong"))!;
    const c = custody("BTC");
    const atUpdate = borrowFeeUsd(p, c, c.lastUpdate);
    expect(atUpdate).toBeCloseTo((Number(c.cumulativeInterestRate - p.cumulativeInterestSnapshot) / 1e9) * p.sizeUsd, 9);
    expect(borrowFeeUsd(p, c, c.lastUpdate + 3600)).toBeGreaterThan(atUpdate);
    const r = borrowRateAnnual(c);
    expect(r).toBeGreaterThan(c.jump.minRateBps / 1e4 - 1e-9);
    expect(r).toBeLessThan(c.jump.maxRateBps / 1e4 + 1e-9);
  });
});

describe("request instructions", () => {
  it("rebuilds a real USDC-funded BTC long request byte for byte", () => {
    const real = fx.openRequestTx;
    const data = Buffer.from(real.data, "base64");
    // params from the real tx: size $9.227582, 5 USDC, Long, max price $59,020.05621, min BTC out 8431 sats
    const { ix, position, positionRequest } = buildOpenRequest({
      owner: new PublicKey(real.accounts[0].pubkey),
      asset: "BTC",
      side: "long",
      collateralUsdcRaw: BigInt(5_000_000),
      sizeUsd: 9.227582,
      priceLimit: 59020.05621,
      minSwapOutRaw: BigInt(8431),
      counter: BigInt(881503633),
    });
    expect(ix.programId.equals(JUP_PERPS_PROGRAM_ID)).toBe(true);
    expect(Buffer.from(ix.data).toString("hex")).toBe(data.toString("hex"));
    expect(ix.keys.map((k) => k.pubkey.toBase58())).toEqual(real.accounts.map((a) => a.pubkey));
    expect(ix.keys[0].isSigner).toBe(true);
    expect(position.toBase58()).toBe(real.accounts[4].pubkey);
    expect(positionRequest.toBase58()).toBe(real.accounts[5].pubkey);
  });

  it("builds a close request for an entire position", () => {
    const owner = new PublicKey(fx.openRequestTx.accounts[0].pubkey);
    const position = positionPda(owner, "SOL", "short");
    const { ix, positionRequest } = buildCloseRequest({ owner, position, asset: "SOL", side: "short", collateral: "USDC", priceLimit: 75, counter: BigInt(7) });
    expect(positionRequest.equals(positionRequestPda(position, BigInt(7), "decrease"))).toBe(true);
    expect(ix.keys).toHaveLength(16);
    // discriminator + collateralUsdDelta 0 + sizeUsdDelta 0 + priceSlippage + None + Some(true) + counter
    expect(ix.data.length).toBe(8 + 8 + 8 + 8 + 1 + 2 + 8);
  });
});

describe("perp maths", () => {
  it("P&L is linear on notional", () => {
    expect(pnlUsd({ side: "long", sizeUsd: 1000, entryPrice: 100 }, 110)).toBeCloseTo(100);
    expect(pnlUsd({ side: "short", sizeUsd: 1000, entryPrice: 100 }, 110)).toBeCloseTo(-100);
  });

  it("liquidation price: leverage reaches the max", () => {
    // 10x long, $100 collateral, no fees, max 500x => liquidated when equity = $2 => move -9.8%
    const liq = liquidationPriceUsd({ side: "long", sizeUsd: 1000, entryPrice: 100, collateralUsd: 100 }, { borrowFeeUsd: 0, closeFeeBps: 0, maxLeverage: 500 })!;
    expect(liq).toBeCloseTo(90.2, 6);
    const short = liquidationPriceUsd({ side: "short", sizeUsd: 1000, entryPrice: 100, collateralUsd: 100 }, { borrowFeeUsd: 0, closeFeeBps: 0, maxLeverage: 500 })!;
    expect(short).toBeCloseTo(109.8, 6);
  });

  it("quotes an open with fees, limits and checks", () => {
    const q = quoteOpen({ asset: "SOL", side: "long", collateralUsdc: 100, leverage: 5, price: 70, slippageBps: 50, assetCustody: custody("SOL"), usdcCustody: custody("USDC"), poolFees: decodePoolFees(acc("pool")) });
    expect(q.sizeUsd).toBe(500);
    expect(q.openFee).toBeCloseTo(0.3);
    expect(q.swapFee).toBeCloseTo(0.1);
    expect(q.priceLimit).toBeCloseTo(70.35);
    expect(Number(q.minSwapOutRaw)).toBeLessThan((100 / 70) * 1e9);
    expect(q.liquidationPrice!).toBeLessThan(70 * 0.81);
    expect(q.problems).toEqual([]);
    const bad = quoteOpen({ asset: "SOL", side: "short", collateralUsdc: 5, leverage: 80, price: 70, slippageBps: 50, assetCustody: custody("SOL"), usdcCustody: custody("USDC"), poolFees: null });
    expect(bad.problems.length).toBeGreaterThanOrEqual(2);
    expect(bad.minSwapOutRaw).toBeNull();
    expect(bad.priceLimit).toBeCloseTo(69.65);
  });
});
