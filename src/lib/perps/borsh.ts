/**
 * Minimal Borsh codec driven by a legacy (pre-0.30) Anchor IDL, which is the format the Jupiter
 * Perps program publishes on-chain. Only the type shapes that program uses are supported.
 * 64/128-bit integers decode to bigint so no precision is lost.
 */
export type IdlType =
  | string
  | { option: IdlType }
  | { vec: IdlType }
  | { array: [IdlType, number] }
  | { defined: string };

export interface IdlTypeDef {
  name: string;
  type:
    | { kind: "struct"; fields: { name: string; type: IdlType }[] }
    | { kind: "enum"; variants: { name: string; fields?: { name: string; type: IdlType }[] }[] };
}

export class BorshCodec {
  private readonly types: Map<string, IdlTypeDef["type"]>;
  constructor(defs: IdlTypeDef[]) {
    this.types = new Map(defs.map((d) => [d.name, d.type]));
  }

  decode(type: IdlType, buf: Uint8Array, offset = 0): { value: unknown; offset: number } {
    const [value, end] = this.dec(type, buf, new DataView(buf.buffer, buf.byteOffset, buf.byteLength), offset);
    return { value, offset: end };
  }

  encode(type: IdlType, value: unknown): Uint8Array {
    const parts: Uint8Array[] = [];
    this.enc(type, value, parts);
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  // DataView (not Buffer) so 64/128-bit reads work with the browser Buffer polyfill too.
  private dec(type: IdlType, b: Uint8Array, v: DataView, o: number): [unknown, number] {
    if (typeof type === "string") {
      switch (type) {
        case "u8": return [v.getUint8(o), o + 1];
        case "i8": return [v.getInt8(o), o + 1];
        case "bool": return [v.getUint8(o) !== 0, o + 1];
        case "u16": return [v.getUint16(o, true), o + 2];
        case "i16": return [v.getInt16(o, true), o + 2];
        case "u32": return [v.getUint32(o, true), o + 4];
        case "i32": return [v.getInt32(o, true), o + 4];
        case "f32": return [v.getFloat32(o, true), o + 4];
        case "f64": return [v.getFloat64(o, true), o + 8];
        case "u64": return [v.getBigUint64(o, true), o + 8];
        case "i64": return [v.getBigInt64(o, true), o + 8];
        case "u128": return [v.getBigUint64(o, true) + (v.getBigUint64(o + 8, true) << BigInt(64)), o + 16];
        case "i128": return [v.getBigUint64(o, true) + (v.getBigInt64(o + 8, true) << BigInt(64)), o + 16];
        case "publicKey": return [b.subarray(o, o + 32), o + 32];
        case "string": {
          const n = v.getUint32(o, true);
          return [new TextDecoder().decode(b.subarray(o + 4, o + 4 + n)), o + 4 + n];
        }
        default: throw new Error(`Unsupported IDL type ${type}`);
      }
    }
    if ("option" in type) return b[o] === 0 ? [null, o + 1] : this.dec(type.option, b, v, o + 1);
    if ("vec" in type) {
      const n = v.getUint32(o, true);
      let p = o + 4;
      const out: unknown[] = [];
      for (let i = 0; i < n; i++) { const [x, e] = this.dec(type.vec, b, v, p); out.push(x); p = e; }
      return [out, p];
    }
    if ("array" in type) {
      const [t, n] = type.array;
      let p = o;
      const out: unknown[] = [];
      for (let i = 0; i < n; i++) { const [x, e] = this.dec(t, b, v, p); out.push(x); p = e; }
      return [out, p];
    }
    const def = this.types.get(type.defined);
    if (!def) throw new Error(`Unknown IDL type ${type.defined}`);
    if (def.kind === "struct") {
      const out: Record<string, unknown> = {};
      let p = o;
      for (const f of def.fields) { const [x, e] = this.dec(f.type, b, v, p); out[f.name] = x; p = e; }
      return [out, p];
    }
    const variant = def.variants[b[o]];
    if (!variant) throw new Error(`Bad enum tag ${b[o]} for ${type.defined}`);
    if (!variant.fields?.length) return [variant.name, o + 1];
    const out: Record<string, unknown> = {};
    let p = o + 1;
    for (const f of variant.fields) { const [x, e] = this.dec(f.type, b, v, p); out[f.name] = x; p = e; }
    return [{ [variant.name]: out }, p];
  }

  private enc(type: IdlType, v: unknown, out: Uint8Array[]): void {
    if (typeof type === "string") {
      const n = (size: number, write: (d: DataView) => void) => { const b = new Uint8Array(size); write(new DataView(b.buffer)); out.push(b); };
      switch (type) {
        case "u8": return n(1, (d) => d.setUint8(0, Number(v)));
        case "bool": return n(1, (d) => d.setUint8(0, v ? 1 : 0));
        case "u32": return n(4, (d) => d.setUint32(0, Number(v), true));
        case "i32": return n(4, (d) => d.setInt32(0, Number(v), true));
        case "u64": return n(8, (d) => d.setBigUint64(0, BigInt(v as bigint | number), true));
        case "i64": return n(8, (d) => d.setBigInt64(0, BigInt(v as bigint | number), true));
        case "publicKey": out.push(Uint8Array.from(v as Uint8Array)); return;
        default: throw new Error(`Unsupported IDL type for encoding ${type}`);
      }
    }
    if ("option" in type) {
      if (v === null || v === undefined) { out.push(Uint8Array.of(0)); return; }
      out.push(Uint8Array.of(1));
      return this.enc(type.option, v, out);
    }
    if ("defined" in type) {
      const def = this.types.get(type.defined);
      if (!def) throw new Error(`Unknown IDL type ${type.defined}`);
      if (def.kind === "struct") {
        const obj = v as Record<string, unknown>;
        for (const f of def.fields) {
          if (!(f.name in obj)) throw new Error(`Missing field ${type.defined}.${f.name}`);
          this.enc(f.type, obj[f.name], out);
        }
        return;
      }
      const idx = def.variants.findIndex((x) => x.name === v);
      if (idx < 0) throw new Error(`Unknown variant ${String(v)} for ${type.defined}`);
      out.push(Uint8Array.of(idx));
      return;
    }
    throw new Error(`Unsupported IDL type for encoding ${JSON.stringify(type)}`);
  }
}
