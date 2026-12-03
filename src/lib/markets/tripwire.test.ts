import { describe, expect, it } from "vitest";
import { decodeTripwire, impliedReference, tripwireMismatch, TRIPWIRE_AUTHORITY } from "./tripwire";

// Live mainnet-beta accounts captured 2026-12-03.
const DOWN_B64 =
  "VFdXSVJFMDFJiPQJ5tIs/bztpfnfDDI/Z7YD0HZIF4QypQPHGY5+H1uxFbAN0gjqrJ8qa+1YtobIfdz1Lm2t8VhwIkMyFp7N7w2Lb9os66QdoV1AldHaOSoNL47Qxse8D0z6yMKAtW0OspCYAQAAAPj///8AAAD/7I0QawAAAACA4xJrAAAAAAAAAAAAAAAAAAAAAAAAAAAE3mDTKQAAAA==";
const UP_B64 =
  "VFdXSVJFMDEALbx1FVAkeMBabGHy4hQ+PBUUKHbo6fg+UpuvUFrKuluxFbAN0gjqrJ8qa+1YtobIfdz1Lm2t8VhwIkMyFp7N7w2Lb9os66QdoV1AldHaOSoNL47Qxse8D0z6yMKAtW30c5LDAQAAAPj///8BAAD87Y0QawAAAACA4xJrAAAAAAAAAAAAAAAAAAAAAAAAAAAJ3mDTKQAAAA==";
const buf = (s: string) => Buffer.from(s, "base64");

describe("tripwire terms", () => {
  const down = decodeTripwire("4FU87FcjXXGn55i5fc2Un34N9PGfDnCahPJTppuuW5MT", buf(DOWN_B64))!;
  const up = decodeTripwire("HMj8iab1fodttLWUzAytqruysfqwUPBTyrmkkKeSwDWa", buf(UP_B64))!;

  it("decodes the live accounts", () => {
    expect(down).toMatchObject({ market: "5x3tH982mEeNKi1PENJcmokH18TUg4jB2XHmoA2Aj8Pg", asset: "SOL", direction: "below", oracleAccount: "7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE" });
    expect(down.strike).toBeCloseTo(68.54586894, 8);
    expect(down.endTs).toBe(Date.UTC(2026, 11, 4, 16) / 1000);
    expect(up).toMatchObject({ market: "1hT4RUt8n2sawvHii5oKb1w2CuiYghenc5saioTFpHo", direction: "above" });
    expect(up.strike).toBeCloseTo(75.76122356, 8);
  });

  it("both strikes sit ±5% around one reference", () => {
    const a = impliedReference(down, "SOL -5% by Dec 4 16:00 UTC")!;
    const b = impliedReference(up, "SOL +5% by Dec 4 16:00 UTC")!;
    expect(a.pct).toBe(-5);
    expect(a.reference).toBeCloseTo(b.reference, 6);
    expect(a.reference).toBeCloseTo(72.153546, 4);
  });

  it("validates against the pm-AMM market", () => {
    const m = { pda: down.market, name: "SOL -5% by Dec 4 16:00 UTC", authority: TRIPWIRE_AUTHORITY.toBase58(), endTs: down.endTs };
    expect(TRIPWIRE_AUTHORITY.toBase58()).toBe("4uS5oMdE8gGdETgA6QtXtVwRBDQnCqTso7q45feE8wuu");
    expect(tripwireMismatch(down, m)).toBeNull();
    expect(tripwireMismatch(down, { ...m, name: "SOL +5% by Dec 4" })).toMatch(/direction/);
    expect(tripwireMismatch(down, { ...m, endTs: m.endTs + 1 })).toMatch(/end time/);
    expect(tripwireMismatch(down, { ...m, authority: "11111111111111111111111111111111" })).toMatch(/authority/);
  });

  it("decodes the touch record (live data after SOL touched the −5% strike)", () => {
    expect(down.tripped).toBeNull(); // captured before the touch
    const after = buf(DOWN_B64);
    Buffer.from("d3b40c98010000004902116b00000000", "hex").copy(after, 136);
    const t = decodeTripwire("x", after)!;
    expect(t.tripped!.price).toBeCloseTo(68.45936851, 6);
    expect(t.tripped!.price).toBeLessThan(t.strike);
    expect(new Date(t.tripped!.ts * 1000).toISOString()).toBe("2026-12-03T05:46:49.000Z");
  });

  it("rejects other data", () => {
    const bad = buf(DOWN_B64);
    bad[116] = 7;
    expect(decodeTripwire("x", bad)).toBeNull();
    expect(decodeTripwire("x", buf(DOWN_B64).subarray(0, 159))).toBeNull();
    const tag = buf(DOWN_B64);
    tag.write("TWCFG001", 0, "latin1");
    expect(decodeTripwire("x", tag)).toBeNull();
  });
});
