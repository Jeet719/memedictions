import { NextResponse } from "next/server";

import {
  MARKET_FEEDS,
  isOracleMarket,
  validateOraclePrice,
} from "../../../../lib/memedictions-oracle-v3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const endpoint =
  "https://pyth.dourolabs.app/hermes/v2/updates/price/latest";

type Sample =
  ReturnType<typeof validateOraclePrice>;

type CacheEntry = {
  sample: Sample;
  expiresAt: number;
};

const priceCache =
  new Map<string, CacheEntry>();

const inFlight =
  new Map<string, Promise<Sample>>();

const retryAfter =
  new Map<string, number>();

const CACHE_MS = 2000;
const FAILURE_COOLDOWN_MS = 10000;

function respond(
  data: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(
    {
      ...data,
      mode: "READ_ONLY",
      monetaryOperationsEnabled: false,
      mainnetEnabled: false,
      settlementAuthorized: false,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function GET(request: Request) {

  const params =
    new URL(request.url).searchParams;

  const values = params.getAll("market");

  if (
    values.length !== 1 ||
    !isOracleMarket(values[0]) ||
    [...params.keys()].some(k => k !== "market")
  ) {
    return respond({
      ok: false,
      code: "INVALID_MARKET",
    }, 400);
  }

  const market = values[0];

  const key =
    process.env.PYTH_API_KEY?.trim();

  if (!key) {
    return respond({
      ok: false,
      market,
      code: "PYTH_ACCESS_PENDING",
    }, 503);
  }

  const now = Date.now();

  const cached = priceCache.get(market);

  if (
    cached &&
    now < cached.expiresAt &&
    Math.floor(now / 1000) -
      cached.sample.timestamp <= 15 &&
    Math.floor(now / 1000) -
      cached.sample.timestamp >= -2
  ) {
    return respond({
      ok: true,
      sample: cached.sample,
      cached: true,
    }, 200);
  }

  priceCache.delete(market);

  if (now < (retryAfter.get(market) ?? 0)) {
    return respond({
      ok: false,
      market,
      code: "ORACLE_RETRY_COOLDOWN",
    }, 503);
  }

  async function requestPrice(): Promise<Sample> {

    const url = new URL(endpoint);

    url.searchParams.append(
      "ids[]", MARKET_FEEDS[market]
    );

    url.searchParams.set("parsed", "true");

    url.searchParams.set(
      "channel", "fixed_rate@1000ms"
    );

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {

      throw new Error(
        response.status === 401 ||
        response.status === 403
          ? "PYTH_ACCESS_DENIED"
          : "PYTH_UNAVAILABLE"
      );
    }

    const data = await response.json();

    if (
      !Array.isArray(data.parsed) ||
      data.parsed.length !== 1
    ) {
      throw new Error(
        "INVALID_ORACLE_RESPONSE"
      );
    }

    return validateOraclePrice(
      market,
      data.parsed[0],
      Math.floor(Date.now() / 1000)
    );
  }

  let task = inFlight.get(market);

  if (!task) {

    task = requestPrice()
      .then(sample => {

        priceCache.set(market, {
          sample,
          expiresAt: Date.now() + CACHE_MS,
        });

        retryAfter.delete(market);

        return sample;
      })
      .catch(error => {

        priceCache.delete(market);

        retryAfter.set(
          market,
          Date.now() + FAILURE_COOLDOWN_MS
        );

        throw error;
      })
      .finally(() => {
        inFlight.delete(market);
      });

    inFlight.set(market, task);
  }

  try {

    const sample = await task;

    const age =
      Math.floor(Date.now() / 1000) -
      sample.timestamp;

    if (age < -2 || age > 15) {

      priceCache.delete(market);

      throw new Error("STALE_PRICE");
    }

    return respond({
      ok: true,
      sample,
      cached: false,
    }, 200);

  } catch (error) {

    const code =
      error instanceof Error
        ? error.message
        : "";

    return respond({
      ok: false,
      market,
      code:
        code === "PYTH_ACCESS_DENIED" ||
        code === "PYTH_UNAVAILABLE"
          ? code
          : "ORACLE_VALIDATION_FAILED",
    }, 503);
  }
}
