import { NextResponse } from "next/server";

import {
  readPythOnchainDisplay,
} from "../../../../lib/memedictions-pyth-onchain-display-v3";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

type Market = "DOGE/USD" | "SOL/USD";

type Result = Awaited<
  ReturnType<typeof readPythOnchainDisplay>
>;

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
  cadenceGuaranteed: false,
} as const;

const cache = new Map<
  Market,
  {
    result: Result;
    expiresAt: number;
  }
>();

const pending = new Map<
  Market,
  Promise<Result>
>();

function respond(
  data: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(
    {
      ...data,
      ...SAFETY,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

function failure(
  market: Market | null,
  code: string,
  status: number
) {
  return respond({
    ok: false,
    market,
    code,
    price: null,
  }, status);
}

async function readCached(
  market: Market
): Promise<Result> {

  const now = Date.now();

  const existing = cache.get(market);

  if (
    existing &&
    now < existing.expiresAt
  ) {

    if (!existing.result.ok) {
      return existing.result;
    }

    const age =
      Math.floor(now / 1000) -
      existing.result.publishTime;

    if (age >= -2 && age <= 60) {
      return existing.result;
    }

  }

  cache.delete(market);

  const active = pending.get(market);

  if (active) return active;

  const task = readPythOnchainDisplay(market)
    .then(result => {

      cache.set(market, {
        result,
        expiresAt:
          Date.now() +
          (result.ok ? 10000 : 15000),
      });

      return result;

    })
    .finally(() => {
      pending.delete(market);
    });

  pending.set(market, task);

  return task;
}

export async function GET(
  request: Request
) {

  const params =
    new URL(request.url).searchParams;

  const markets =
    params.getAll("market");

  if (
    markets.length !== 1 ||
    Array.from(params.keys()).some(
      key => key !== "market"
    )
  ) {

    return failure(
      null,
      "INVALID_QUERY",
      400
    );

  }

  const market = markets[0];

  if (
    market !== "DOGE/USD" &&
    market !== "SOL/USD"
  ) {

    return failure(
      null,
      "INVALID_MARKET",
      400
    );

  }

  try {

    const result =
      await readCached(market);

    if (!result.ok) {

      return failure(
        market,
        result.code,
        503
      );

    }

    const ageSeconds =
      Math.floor(Date.now() / 1000) -
      result.publishTime;

    if (
      ageSeconds < -2 ||
      ageSeconds > 60
    ) {

      cache.delete(market);

      return failure(
        market,
        "STALE_OR_FUTURE_PRICE",
        503
      );

    }

    return respond({
      ...result,
      ageSeconds,
      displayStatus:
        ageSeconds <= 15
          ? "RECENT"
          : "DELAYED",
      onChainVerified: true,
      liveCadenceGuaranteed: false,
    }, 200);

  } catch {

    return failure(
      market,
      "PYTH_ONCHAIN_UNAVAILABLE",
      503
    );

  }
}
