import {
  Connection,
  PublicKey,
  type AccountInfo,
} from "@solana/web3.js";

import { createHash } from "node:crypto";

type Market = "DOGE/USD" | "SOL/USD";

const RPC = "https://api.devnet.solana.com";

const GENESIS =
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

const PUSH = new PublicKey(
  "pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT"
);

const RECEIVER = new PublicKey(
  "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ"
);

const DISC = createHash("sha256")
  .update("account:PriceUpdateV2")
  .digest()
  .subarray(0, 8);

const FEEDS = {
  "DOGE/USD": {
    id: "dcef50dd0a4cd2dcc17e45df1676dcb336a11a61c69df7a0299b0150c672d25c",
    address: "681QkKLoAQrB5h23Ewq9c8rjM19RBuzqwXZf2RPr9Pyw",
  },
  "SOL/USD": {
    id: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    address: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
  },
} as const;

const SAFETY = {
  network: "devnet",
  provider: "PYTH",
  source: "PYTH_ONCHAIN",
  mode: "READ_ONLY",
  purpose: "DISPLAY_ONLY",
  monetaryOperationsEnabled: false,
  predictionAuthorized: false,
  settlementAuthorized: false,
  signingAuthorized: false,
  broadcastAllowed: false,
  mainnetEnabled: false,
} as const;

function requireValid(
  condition: boolean,
  code: string
): asserts condition {
  if (!condition) throw new Error(code);
}

function getFeed(market: Market) {
  requireValid(
    market === "DOGE/USD" ||
    market === "SOL/USD",
    "INVALID_MARKET"
  );

  return FEEDS[market];
}

export function decodePythOnchainDisplay(
  market: Market,
  address: PublicKey,
  account: AccountInfo<Buffer> | null,
  contextSlot: number,
  now: number
) {
  const feed = getFeed(market);

  const [expected] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.alloc(2),
        Buffer.from(feed.id, "hex"),
      ],
      PUSH
    );

  requireValid(
    expected.toBase58() === feed.address &&
    expected.equals(address),
    "INVALID_PRICE_ADDRESS"
  );

  requireValid(
    Number.isSafeInteger(contextSlot) &&
    contextSlot > 0 &&
    Number.isSafeInteger(now) &&
    now > 0,
    "INVALID_CONTEXT"
  );

  requireValid(
    account !== null,
    "PRICE_ACCOUNT_MISSING"
  );

  requireValid(
    account.owner.equals(RECEIVER) &&
    account.executable === false,
    "INVALID_PRICE_OWNER"
  );

  const d = account.data;

  requireValid(
    d.length === 134,
    "INVALID_PRICE_LENGTH"
  );

  requireValid(
    d.subarray(0, 8).equals(DISC),
    "INVALID_PRICE_DISCRIMINATOR"
  );

  requireValid(
    d[40] === 1,
    "FULL_VERIFICATION_REQUIRED"
  );

  requireValid(
    d.subarray(41, 73).toString("hex") === feed.id,
    "INVALID_PRICE_FEED"
  );

  const raw = d.readBigInt64LE(73);
  const confidence = d.readBigUInt64LE(81);
  const exponent = d.readInt32LE(89);
  const published = d.readBigInt64LE(93);
  const previous = d.readBigInt64LE(101);
  const postedSlot = d.readBigUInt64LE(125);

  requireValid(
    raw > BigInt(0),
    "INVALID_PRICE"
  );

  requireValid(
    exponent >= -18 && exponent <= 0,
    "INVALID_EXPONENT"
  );

  requireValid(
    confidence * BigInt(100) <=
      raw * BigInt(2),
    "EXCESSIVE_CONFIDENCE"
  );

  requireValid(
    published > BigInt(0) &&
    published <= BigInt(Number.MAX_SAFE_INTEGER) &&
    previous > BigInt(0) &&
    previous <= published,
    "INVALID_PUBLISH_TIME"
  );

  requireValid(
    postedSlot > BigInt(0) &&
    postedSlot <= BigInt(contextSlot),
    "INVALID_POSTED_SLOT"
  );

  const publishTime = Number(published);
  const ageSeconds = now - publishTime;

  requireValid(
    ageSeconds >= -2,
    "FUTURE_PRICE"
  );

  requireValid(
    ageSeconds <= 60,
    "STALE_PRICE"
  );

  const price = Number(raw) * 10 ** exponent;

  requireValid(
    Number.isFinite(price) && price > 0,
    "INVALID_DECIMAL_PRICE"
  );

  return {
    ...SAFETY,
    ok: true as const,
    market,
    feedId: feed.id,
    accountAddress: feed.address,
    verification: "FULL" as const,
    price,
    priceRaw: raw.toString(),
    confidenceRaw: confidence.toString(),
    exponent,
    publishTime,
    ageSeconds,
    contextSlot,
    postedSlot: postedSlot.toString(),
    freshnessLimitSeconds: 60,
    cadenceGuaranteed: false,
  };
}

export async function readPythOnchainDisplay(
  market: Market
) {
  try {
    const feed = getFeed(market);

    const deadline = AbortSignal.timeout(10000);

    const connection = new Connection(RPC, {
      commitment: "finalized",
      disableRetryOnRateLimit: true,
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: deadline,
        }),
    });

    requireValid(
      await connection.getGenesisHash() === GENESIS,
      "WRONG_NETWORK"
    );

    const address = new PublicKey(feed.address);

    const snapshot =
      await connection.getAccountInfoAndContext(
        address,
        "finalized"
      );

    requireValid(
      !deadline.aborted,
      "RPC_TIMEOUT"
    );

    return decodePythOnchainDisplay(
      market,
      address,
      snapshot.value,
      snapshot.context.slot,
      Math.floor(Date.now() / 1000)
    );

  } catch (error) {
    const code =
      error instanceof Error &&
      /^[A-Z_]{3,64}$/.test(error.message)
        ? error.message
        : "PYTH_ONCHAIN_UNAVAILABLE";

    return {
      ...SAFETY,
      ok: false as const,
      market,
      code,
      price: null,
      cadenceGuaranteed: false,
    };
  }
}
