"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

type Market = "SOL/USD" | "DOGE/USD";

type HistoricalResult = {
  roundId: string;
  market: Market;
  address: string;
  resultAddress: string;
  outcome: "UP" | "DOWN" | "TIE";
  opening: string;
  closing: string;
  closedAt: string;
};

function formatPrice(raw: string): string {

  if (!/^[0-9]{1,19}$/.test(raw)) {
    throw new Error("INVALID_PRICE");
  }

  const value = BigInt(raw);

  if (value <= BigInt(0)) {
    throw new Error("INVALID_PRICE");
  }

  const digits = value.toString().padStart(9,"0");

  return "$" +
    digits.slice(0,-8) +
    "." +
    digits.slice(-8);
}

function validRoundId(value: string): boolean {

  return /^(0|[1-9][0-9]{0,19})$/.test(value) &&
    BigInt(value) <= BigInt("18446744073709551615");
}

export default function HistoricalRound() {

  const [market,setMarket] =
    useState<Market>("SOL/USD");

  const [roundId,setRoundId] =
    useState("");

  const [result,setResult] =
    useState<HistoricalResult | null>(null);

  const [loading,setLoading] =
    useState(false);

  const [message,setMessage] =
    useState("");

  const controller =
    useRef<AbortController | null>(null);

  useEffect(() => {

    return () => controller.current?.abort();

  },[]);

  function reset() {

    controller.current?.abort();

    controller.current = null;

    setResult(null);

    setMessage("");

    setLoading(false);
  }

  async function lookup(event: FormEvent<HTMLFormElement>) {

    event.preventDefault();

    reset();

    const id = roundId.trim();

    if (!validRoundId(id)) {

      setMessage("Enter a valid round ID.");

      return;
    }

    const request = new AbortController();

    controller.current = request;

    setLoading(true);

    const timeout = setTimeout(
      () => request.abort(),
      20000
    );

    try {

      const query = new URLSearchParams({
        market,
        roundId:id,
      });

      const response = await fetch(
        "/api/devnet-v3/rounds?" +
        query.toString(),
        {
          method:"GET",
          cache:"no-store",
          signal:request.signal,
        }
      );

      if (!response.ok) {
        throw new Error("ROUND_UNAVAILABLE");
      }

      const data = await response.json();

      if (
        controller.current !== request ||
        request.signal.aborted
      ) {
        return;
      }

      if (
        data.ok !== true ||
        data.network !== "devnet" ||
        data.mode !== "READ_ONLY" ||
        data.market !== market ||
        data.roundId !== id ||
        data.monetaryOperationsEnabled !== false ||
        data.mainnetEnabled !== false ||
        data.predictionAuthorized !== false ||
        data.settlementAuthorized !== false ||
        data.activeRoundVerified !== false
      ) {

        throw new Error("UNEXPECTED_RESPONSE");
      }

      if (data.state !== "ROUND_RESOLVED") {

        setMessage(
          "No resolved result is available for this round."
        );

        return;
      }

      if (
        data.phase !== "RESOLVED" ||
        data.resultConsistent !== true ||
        data.round?.statusRaw !== 1 ||
        data.priceExponent !== -8 ||
        data.classificationBasis !==
          "FINALIZED_ACCOUNT_SNAPSHOT" ||
        data.eligibleForPrediction !== false ||
        data.signingAuthorized !== false ||
        data.broadcastAllowed !== false ||
        data.result?.round !== data.round?.address ||
        data.result?.authority !== data.round?.authority ||
        data.result?.openingPriceRaw !==
          data.openingPriceRaw ||
        data.result?.closingPriceRaw !==
          data.closingPriceRaw ||
        data.round?.openingPriceRaw !==
          data.openingPriceRaw ||
        data.result?.closedAt !== data.closedAt
      ) {

        throw new Error("UNVERIFIED_RESULT");
      }

      const opening =
        formatPrice(data.openingPriceRaw);

      const closing =
        formatPrice(data.closingPriceRaw);

      const a = BigInt(data.openingPriceRaw);

      const b = BigInt(data.closingPriceRaw);

      const expected =
        b > a ? "UP" :
        b < a ? "DOWN" : "TIE";

      const code =
        expected === "UP" ? 0 :
        expected === "DOWN" ? 1 : 2;

      if (
        data.outcome !== expected ||
        data.result.outcomeRaw !== code
      ) {

        throw new Error("OUTCOME_MISMATCH");
      }

      const address = data.round.address;

      const resultAddress = data.result.address;

      const publicKey =
        /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

      if (
        typeof address !== "string" ||
        typeof resultAddress !== "string" ||
        !publicKey.test(address) ||
        !publicKey.test(resultAddress)
      ) {

        throw new Error("INVALID_ADDRESS");
      }

      const timestamp = Number(data.closedAt);

      if (
        !Number.isSafeInteger(timestamp) ||
        timestamp <= 0 ||
        timestamp > 8640000000000
      ) {

        throw new Error("INVALID_TIMESTAMP");
      }

      setResult({
        roundId:id,
        market,
        address,
        resultAddress,
        outcome:expected,
        opening,
        closing,
        closedAt:new Date(
          timestamp * 1000
        ).toISOString(),
      });

    } catch {

      if (controller.current === request) {

        setMessage(
          "Unable to verify the historical round. Please try again."
        );
      }

    } finally {

      clearTimeout(timeout);

      if (controller.current === request) {

        setLoading(false);

        controller.current = null;
      }
    }
  }

  return (

    <section
      id="historical-rounds"
      className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6"
      aria-labelledby="historical-round-title"
    >

      <p className="text-xs font-semibold text-slate-400">
        SOLANA DEVNET · READ ONLY
      </p>

      <h2
        id="historical-round-title"
        className="mt-2 text-xl font-semibold"
      >
        Historical round verification
      </h2>

      <p className="mt-2 text-sm text-slate-400">
        Inspect finalized prediction market results.
        No wallet connection required.
      </p>

      <form
        onSubmit={lookup}
        className="mt-5 flex flex-wrap items-end gap-3"
      >

        <label className="flex flex-col gap-2 text-sm">

          Market

          <select
            value={market}
            onChange={event => {

              reset();

              setMarket(
                event.target.value as Market
              );
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-3"
          >
            <option>SOL/USD</option>
            <option>DOGE/USD</option>
          </select>

        </label>

        <label className="flex min-w-0 flex-1 flex-col gap-2 text-sm">

          Round ID

          <input
            value={roundId}
            onChange={event => {

              reset();

              setRoundId(event.target.value);
            }}
            inputMode="numeric"
            maxLength={20}
            placeholder="Enter round ID"
            className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-3"
          />

        </label>

        <button
          type="submit"
          disabled={loading}
          className="rounded-lg border border-slate-600 px-4 py-3 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Verifying..." : "Verify round"}
        </button>

      </form>

      <div aria-live="polite">

        {message && (
          <p className="mt-4 text-sm text-amber-300">
            {message}
          </p>
        )}

        {result && (

          <div
            data-historical-state="RESOLVED"
            className="mt-5 rounded-xl border border-slate-700 bg-slate-950 p-5"
          >

            <div className="flex items-center justify-between gap-3">

              <span className="text-sm text-emerald-400">
                FINALIZED · RESOLVED
              </span>

              <strong className={
                result.outcome === "DOWN"
                  ? "text-2xl text-red-400"
                  : result.outcome === "UP"
                    ? "text-2xl text-emerald-400"
                    : "text-2xl text-slate-300"
              }>
                {result.outcome}
              </strong>

            </div>

            <h3 className="mt-3 text-lg font-semibold">
              {result.market}
            </h3>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">

              <div>
                <p className="text-xs text-slate-400">
                  Opening price
                </p>
                <strong className="break-all">
                  {result.opening}
                </strong>
              </div>

              <div>
                <p className="text-xs text-slate-400">
                  Closing price
                </p>
                <strong className="break-all">
                  {result.closing}
                </strong>
              </div>

            </div>

            <p className="mt-4 break-all text-xs text-slate-400">
              Round ID: {result.roundId}
            </p>

            <p className="mt-2 text-xs text-slate-400">
              Resolved: {result.closedAt}
            </p>

            <div className="mt-4 flex flex-wrap gap-4 text-sm">

              <a
                href={
                  "https://explorer.solana.com/address/" +
                  result.address +
                  "?cluster=devnet"
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-400"
              >
                View round ↗
              </a>

              <a
                href={
                  "https://explorer.solana.com/address/" +
                  result.resultAddress +
                  "?cluster=devnet"
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-400"
              >
                View result ↗
              </a>

            </div>

            <p className="mt-4 text-xs text-slate-400">
              Historical result only. No prediction,
              payout or claim is authorized.
            </p>

          </div>
        )}

      </div>

    </section>
  );
}
