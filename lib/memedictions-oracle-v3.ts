export const MARKET_FEEDS = {
  "DOGE/USD":
    "dcef50dd0a4cd2dcc17e45df1676dcb336a11a61c69df7a0299b0150c672d25c",
  "SOL/USD":
    "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
} as const;

export type OracleMarket =
  keyof typeof MARKET_FEEDS;

export function isOracleMarket(
  value: unknown
): value is OracleMarket {
  return value === "DOGE/USD" ||
         value === "SOL/USD";
}

export function validateOraclePrice(
  market: OracleMarket,
  input: unknown,
  now: number
) {

  if (!isOracleMarket(market)) {
    throw new Error("INVALID_MARKET");
  }

  if (
    !Number.isSafeInteger(now) ||
    now <= 0
  ) {
    throw new Error("INVALID_CLOCK");
  }

  if (!input || typeof input !== "object") {
    throw new Error("INVALID_FEED");
  }

  const item = input as {
    id?: unknown;
    price?: {
      price?: unknown;
      conf?: unknown;
      expo?: unknown;
      publish_time?: unknown;
    };
  };

  if (
    typeof item.id !== "string" ||
    item.id.replace(/^0x/, "").toLowerCase()
      !== MARKET_FEEDS[market]
  ) {
    throw new Error("FEED_MISMATCH");
  }

  const p = item.price;

  if (
    !p ||
    typeof p.price !== "string" ||
    typeof p.conf !== "string" ||
    !/^[0-9]{1,19}$/.test(p.price) ||
    !/^[0-9]{1,19}$/.test(p.conf) ||
    typeof p.expo !== "number" ||
    !Number.isInteger(p.expo) ||
    p.expo < -18 ||
    p.expo > 0 ||
    typeof p.publish_time !== "number" ||
    !Number.isSafeInteger(p.publish_time)
  ) {
    throw new Error("INVALID_PRICE_FORMAT");
  }

  const raw = BigInt(p.price);
  const confidence = BigInt(p.conf);

  if (
    raw <= BigInt(0) ||
    raw > BigInt("9223372036854775807") ||
    confidence > BigInt("18446744073709551615")
  ) {
    throw new Error("INVALID_PRICE_RANGE");
  }

  const age = now - p.publish_time;

  if (age < -2 || age > 15) {
    throw new Error("STALE_OR_FUTURE_PRICE");
  }

  // Preliminary display-quality threshold: 2%.
  if (confidence * BigInt(100) >
      raw * BigInt(2)) {
    throw new Error("EXCESSIVE_CONFIDENCE");
  }

  const price =
    Number(raw) * Math.pow(10, p.expo);

  if (!Number.isFinite(price) || price <= 0) {
    throw new Error("INVALID_DECIMAL_PRICE");
  }

  return {
    market,
    feedId: MARKET_FEEDS[market],
    timestamp: p.publish_time,
    price,
    rawPrice: p.price,
    confidence: p.conf,
    exponent: p.expo,
    source: "PYTH_HERMES",
    purpose: "DISPLAY_ONLY",
    onChainVerified: false,
  };
}
