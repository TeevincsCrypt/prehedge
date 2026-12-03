// Shared helpers for PRE-HEDGE operator scripts (CommonJS: @anchor-lang/core is CJS).
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");

const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"); // devnet mUSDC
// Devnet only (mUSDC mint above). Deliberately NOT RPC_URL, which points at mainnet in the app.
const RPC = process.env.DEVNET_RPC_URL || "https://api.devnet.solana.com";
const MAINNET_RPC = process.env.MAINNET_RPC_URL || "https://api.mainnet-beta.solana.com";
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
const REGISTRY = path.join(__dirname, "..", "data", "prehedge-markets.json");

const PYTH = {
  SOL: { feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", account: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE" },
  BTC: { feedId: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43", account: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo" },
  ETH: { feedId: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace", account: "42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC" },
};

function decodePriceUpdateV2(buf) {
  let o = 8 + 32;
  o += buf[o] === 0 ? 2 : 1;
  const feedId = buf.subarray(o, o + 32).toString("hex");
  o += 32;
  const price = buf.readBigInt64LE(o); o += 8;
  const conf = buf.readBigUInt64LE(o); o += 8;
  const expo = buf.readInt32LE(o); o += 4;
  const publishTime = Number(buf.readBigInt64LE(o));
  return { feedId, price: Number(price) * 10 ** expo, conf: Number(conf) * 10 ** expo, publishTime };
}

/** Freshest Pyth price for `asset` across mainnet-beta and devnet push accounts. */
async function readPyth(asset) {
  const key = new PublicKey(PYTH[asset].account);
  const reads = await Promise.allSettled(
    [["mainnet-beta", MAINNET_RPC], ["devnet", RPC]].map(async ([cluster, url]) => {
      const info = await new Connection(url, "confirmed").getAccountInfo(key);
      if (!info) throw new Error("missing");
      const d = decodePriceUpdateV2(info.data);
      if (d.feedId !== PYTH[asset].feedId) throw new Error("feed id mismatch");
      return { ...d, cluster };
    }),
  );
  const ok = reads.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!ok.length) throw new Error(`no Pyth price for ${asset}`);
  return ok.sort((a, b) => b.publishTime - a.publishTime)[0];
}

function loadKeypair() {
  const file = process.env.BUILDER_KEYPAIR || path.join(__dirname, "..", ".secrets", "builder-wallet.json");
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const kp = Keypair.generate();
    fs.writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    console.log(`created builder keypair ${file} (DEVNET ONLY — never commit, never reuse on mainnet)`);
    return kp;
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
}

function signingClient(kp) {
  const conn = new Connection(RPC, "confirmed");
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  return { conn, client: PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT) };
}

async function usdcBalance(conn, owner) {
  try {
    return Number((await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, owner))).value.uiAmount);
  } catch {
    return 0;
  }
}

async function faucet(conn, owner) {
  const res = await fetch(FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: owner.toBase58() }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status, error: body.error, retryAfter: res.headers.get("Retry-After") };
  await conn.confirmTransaction(body.signature, "confirmed");
  return { ok: true, ...body };
}

function readRegistry() {
  if (!fs.existsSync(REGISTRY)) return { version: 1, program: PROGRAM_ID.toBase58(), cluster: "devnet", markets: [] };
  return JSON.parse(fs.readFileSync(REGISTRY, "utf8"));
}
function writeRegistry(reg) {
  fs.mkdirSync(path.dirname(REGISTRY), { recursive: true });
  fs.writeFileSync(REGISTRY, JSON.stringify(reg, null, 2) + "\n");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { PROGRAM_ID, USDC_MINT, RPC, PYTH, LAMPORTS_PER_SOL, readPyth, loadKeypair, signingClient, usdcBalance, faucet, readRegistry, writeRegistry, sleep, PublicKey };
