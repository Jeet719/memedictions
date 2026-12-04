"use client";

import {
  useEffect,
  useState,
} from "react";

import type {
  Market,
  PriceSample,
} from "./market-chart";

import {
  validateDisplaySample,
  validateOnchainDisplaySample,
  sampleFreshnessLimit,
  appendSample,
} from "./market-data";

type MarketState = {
  market: Market;
  samples: PriceSample[];
  status:
    | "CONNECTING"
    | "AVAILABLE"
    | "UNAVAILABLE";
};

// Bounded browser-session history.
// Never persisted to storage or exposed as a fresh
// price before a new successful oracle response.
const marketHistory: Record<Market, PriceSample[]> = {
  "DOGE/USD": [],
  "SOL/USD": [],
};

export function useMarketData(market: Market) {

  const [state, setState] =
    useState<MarketState>({
      market,
      samples: [],
      status: "CONNECTING",
    });

  const [clock, setClock] = useState(
    () => Math.floor(Date.now() / 1000)
  );

  useEffect(() => {

    const timer = window.setInterval(() => {

      setClock(
        Math.floor(Date.now() / 1000)
      );

    },1000);

    return () => window.clearInterval(timer);

  },[]);

  useEffect(() => {

    let active = true;

    let timer:
      ReturnType<typeof setTimeout> |
      undefined;

    let controller:
      AbortController |
      undefined;

    let history: PriceSample[] =
      marketHistory[market].slice(-600);

    let hermesRetryAt = 0;

    setState({
      market,
      samples: history,
      status: "CONNECTING",
    });

    async function read(
      source: "PYTH_HERMES" | "PYTH_ONCHAIN"
    ): Promise<PriceSample> {

      if (!active || document.hidden) {
        throw new Error("POLL_INACTIVE");
      }

      const current = new AbortController();

      controller = current;

      const timeout = setTimeout(
        () => current.abort(),
        source === "PYTH_HERMES"
          ? 10000
          : 15000
      );

      try {

        const endpoint =
          source === "PYTH_HERMES"
            ? "/api/devnet-v3/prices"
            : "/api/devnet-v3/prices-onchain";

        const response = await fetch(
          endpoint + "?market=" +
            encodeURIComponent(market),
          {
            method: "GET",
            cache: "no-store",
            signal: current.signal,
          }
        );

        if (!response.ok) {
          throw new Error("ORACLE_UNAVAILABLE");
        }

        const payload = await response.json();

        if (
          !active ||
          current.signal.aborted ||
          document.hidden
        ) {
          throw new Error("POLL_INACTIVE");
        }

        const now = Math.floor(Date.now() / 1000);

        return source === "PYTH_HERMES"
          ? validateDisplaySample(market,payload,now)
          : validateOnchainDisplaySample(
              market,payload,now
            );

      } finally {

        clearTimeout(timeout);

        if (controller === current) {
          controller = undefined;
        }

      }

    }

    async function poll() {

      if (!active) return;

      if (document.hidden) {

        setState({
          market,
          samples: history,
          status: "UNAVAILABLE",
        });

        timer = setTimeout(poll,15000);
        return;

      }

      let delay = 15000;

      try {

        let sample: PriceSample | null = null;

        if (Date.now() >= hermesRetryAt) {

          try {

            sample = await read("PYTH_HERMES");

          } catch {

            hermesRetryAt = Date.now() + 60000;

          }

        }

        if (!active || document.hidden) return;

        if (!sample) {

          sample = await read("PYTH_ONCHAIN");

        }

        if (!active || document.hidden) return;

        const last = history[history.length - 1];

        if (last && last.source !== sample.source) {

          history = [];
          marketHistory[market] = [];

        }

        history = appendSample(
          market,
          history,
          sample
        );

        marketHistory[market] = history.slice(-600);

        setClock(Math.floor(Date.now() / 1000));

        setState({
          market,
          samples: history,
          status: "AVAILABLE",
        });

        delay =
          sample.source === "PYTH_HERMES"
            ? 3000
            : 12000;

      } catch {

        if (!active) return;

        setState({
          market,
          samples: history,
          status: "UNAVAILABLE",
        });

      } finally {

        if (active) {

          timer = setTimeout(poll,delay);

        }

      }

    }

    function visibilityChanged() {

      if (document.hidden) {

        controller?.abort();

        setState({
          market,
          samples: history,
          status: "UNAVAILABLE",
        });

      }

    }

    document.addEventListener(
      "visibilitychange",
      visibilityChanged
    );

    void poll();

    return () => {

      active = false;

      clearTimeout(timer);

      controller?.abort();

      document.removeEventListener(
        "visibilitychange",
        visibilityChanged
      );

    };

  },[market]);

  const current =
    state.market === market
      ? state
      : {
          market,
          samples: [],
          status: "CONNECTING" as const,
        };

  const last = current.samples[
    current.samples.length - 1
  ];

  const age = last
    ? clock - last.timestamp
    : Infinity;

  const fresh =
    !!last &&
    current.status === "AVAILABLE" &&
    age >= -2 &&
    age <= sampleFreshnessLimit(last);

  return {
    ...current,
    fresh,
    age,
    clock,
    source: last?.source ?? null,
  };

}
