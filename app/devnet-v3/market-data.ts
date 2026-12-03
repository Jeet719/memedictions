import type {
  Market,
  PriceSample,
} from "./market-chart";

const FEEDS = {
  "DOGE/USD":
    "dcef50dd0a4cd2dcc17e45df1676dcb336a11a61c69df7a0299b0150c672d25c",
  "SOL/USD":
    "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
} as const;

export function validateDisplaySample(
  market: Market,
  payload: unknown,
  now: number
): PriceSample {

  if (
    market !== "DOGE/USD" &&
    market !== "SOL/USD"
  ) {
    throw new Error("INVALID_MARKET");
  }

  if (
    !Number.isSafeInteger(now) ||
    now <= 0
  ) {
    throw new Error("INVALID_CLOCK");
  }

  if (!payload || typeof payload !== "object") {
    throw new Error("INVALID_RESPONSE");
  }

  const data = payload as Record<string, unknown>;

  if (
    data.ok !== true ||
    data.mode !== "READ_ONLY" ||
    data.monetaryOperationsEnabled !== false ||
    data.mainnetEnabled !== false ||
    data.settlementAuthorized !== false
  ) {
    throw new Error("UNSAFE_RESPONSE");
  }

  if (
    !data.sample ||
    typeof data.sample !== "object"
  ) {
    throw new Error("MISSING_SAMPLE");
  }

  const sample =
    data.sample as Record<string, unknown>;

  if (
    sample.market !== market ||
    sample.feedId !== FEEDS[market] ||
    sample.source !== "PYTH_HERMES" ||
    sample.purpose !== "DISPLAY_ONLY" ||
    sample.onChainVerified !== false
  ) {
    throw new Error("INVALID_SAMPLE_IDENTITY");
  }

  if (
    typeof sample.price !== "number" ||
    !Number.isFinite(sample.price) ||
    sample.price <= 0 ||
    typeof sample.timestamp !== "number" ||
    !Number.isSafeInteger(sample.timestamp)
  ) {
    throw new Error("INVALID_SAMPLE");
  }

  const age = now - sample.timestamp;

  if (age < -2 || age > 15) {
    throw new Error("STALE_SAMPLE");
  }

  return {
    market,
    price: sample.price,
    timestamp: sample.timestamp,
    source: "PYTH_HERMES",
  };
}

const ONCHAIN_ADDRESSES = {
  "DOGE/USD":
    "681QkKLoAQrB5h23Ewq9c8rjM19RBuzqwXZf2RPr9Pyw",
  "SOL/USD":
    "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
} as const;

export function validateOnchainDisplaySample(
  market: Market,
  payload: unknown,
  now: number
): PriceSample {

  if (
    market !== "DOGE/USD" &&
    market !== "SOL/USD"
  ) {
    throw new Error("INVALID_MARKET");
  }

  if (
    !Number.isSafeInteger(now) ||
    now <= 0 ||
    !payload ||
    typeof payload !== "object"
  ) {
    throw new Error("INVALID_RESPONSE");
  }

  const data = payload as Record<string, unknown>;

  if (
    data.ok !== true ||
    data.network !== "devnet" ||
    data.provider !== "PYTH" ||
    data.source !== "PYTH_ONCHAIN" ||
    data.mode !== "READ_ONLY" ||
    data.purpose !== "DISPLAY_ONLY" ||
    data.verification !== "FULL" ||
    data.onChainVerified !== true ||
    data.cadenceGuaranteed !== false ||
    data.liveCadenceGuaranteed !== false ||
    data.freshnessLimitSeconds !== 60 ||
    data.monetaryOperationsEnabled !== false ||
    data.predictionAuthorized !== false ||
    data.settlementAuthorized !== false ||
    data.signingAuthorized !== false ||
    data.broadcastAllowed !== false ||
    data.mainnetEnabled !== false
  ) {
    throw new Error("UNSAFE_ONCHAIN_RESPONSE");
  }

  if (
    data.market !== market ||
    data.feedId !== FEEDS[market] ||
    data.accountAddress !== ONCHAIN_ADDRESSES[market]
  ) {
    throw new Error("INVALID_ONCHAIN_IDENTITY");
  }

  if (
    typeof data.price !== "number" ||
    !Number.isFinite(data.price) ||
    data.price <= 0 ||
    typeof data.publishTime !== "number" ||
    !Number.isSafeInteger(data.publishTime) ||
    data.publishTime <= 0 ||
    typeof data.priceRaw !== "string" ||
    !/^[1-9][0-9]{0,18}$/.test(data.priceRaw) ||
    typeof data.confidenceRaw !== "string" ||
    !/^(0|[1-9][0-9]{0,19})$/.test(data.confidenceRaw) ||
    typeof data.exponent !== "number" ||
    !Number.isInteger(data.exponent) ||
    data.exponent < -18 ||
    data.exponent > 0
  ) {
    throw new Error("INVALID_ONCHAIN_SAMPLE");
  }

  const raw = BigInt(data.priceRaw);
  const conf = BigInt(data.confidenceRaw);

  if (
    raw > BigInt("9223372036854775807") ||
    conf > BigInt("18446744073709551615") ||
    conf * BigInt(100) > raw * BigInt(2) ||
    data.price !== Number(raw) * 10 ** data.exponent
  ) {
    throw new Error("INVALID_PRICE_BINDING");
  }

  const age = now - data.publishTime;

  if (age < -2 || age > 60) {
    throw new Error("STALE_ONCHAIN_SAMPLE");
  }

  return {
    market,
    price: data.price,
    timestamp: data.publishTime,
    source: "PYTH_ONCHAIN",
  };
}

export function sampleFreshnessLimit(
  sample: PriceSample
): number {
  return sample.source === "PYTH_ONCHAIN" ? 60 : 15;
}

export function appendSample(
  market: Market,
  previous: readonly PriceSample[],
  sample: PriceSample
): PriceSample[] {

  const current = previous.filter(
    item =>
      item.market === market &&
      item.source === sample.source
  );

  if (sample.market !== market) {
    throw new Error("CROSS_MARKET_SAMPLE");
  }

  const last = current[current.length - 1];

  if (last) {

    if (sample.timestamp < last.timestamp) {
      throw new Error("OUT_OF_ORDER_SAMPLE");
    }

    if (sample.timestamp === last.timestamp) {

      if (sample.price !== last.price) {
        throw new Error("CONFLICTING_SAMPLE");
      }

      return current.slice(-600);
    }
  }

  return [...current, sample].slice(-600);
}
