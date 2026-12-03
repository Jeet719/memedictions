"use client";

import {
  useEffect,
  useState,
} from "react";

import type {
  RoundMarket,
} from "./round-timing";

import {
  validateAutomaticRoundSnapshot,
} from "./round-state";

export type RoundDiscoveryView = {
  market: RoundMarket;

  state:
    | "LOADING"
    | "ROUND_NOT_FOUND"
    | "ROUND_CANDIDATE_UNVERIFIED"
    | "UNAVAILABLE";

  chainTime: number | null;
  contextSlot: number | null;
  receivedAt: number | null;

  activeRoundVerified: false;
  monetaryOperationsEnabled: false;
  predictionAuthorized: false;
  settlementAuthorized: false;
  signingAuthorized: false;
  broadcastAllowed: false;
  mainnetEnabled: false;
};

const SAFETY = {
  activeRoundVerified: false,
  monetaryOperationsEnabled: false,
  predictionAuthorized: false,
  settlementAuthorized: false,
  signingAuthorized: false,
  broadcastAllowed: false,
  mainnetEnabled: false,
} as const;

export function emptyRoundView(
  market: RoundMarket,
  state: "LOADING" | "UNAVAILABLE"
): RoundDiscoveryView {

  return {
    market,
    state,
    chainTime: null,
    contextSlot: null,
    receivedAt: null,
    ...SAFETY,
  };

}

export function currentRoundView(
  market: RoundMarket,
  view: RoundDiscoveryView,
  now: number
): RoundDiscoveryView {

  if (view.market !== market) {
    return emptyRoundView(market,"LOADING");
  }

  if (
    view.state === "LOADING" ||
    view.state === "UNAVAILABLE"
  ) {
    return emptyRoundView(market,view.state);
  }

  if (
    view.activeRoundVerified !== false ||
    view.monetaryOperationsEnabled !== false ||
    view.predictionAuthorized !== false ||
    view.settlementAuthorized !== false ||
    view.signingAuthorized !== false ||
    view.broadcastAllowed !== false ||
    view.mainnetEnabled !== false
  ) {
    return emptyRoundView(market,"UNAVAILABLE");
  }

  if (
    view.state !== "ROUND_NOT_FOUND" &&
    view.state !== "ROUND_CANDIDATE_UNVERIFIED"
  ) {
    return emptyRoundView(market,"UNAVAILABLE");
  }

  if (
    !Number.isSafeInteger(now) ||
    now <= 0 ||
    view.receivedAt === null ||
    !Number.isSafeInteger(view.receivedAt) ||
    view.receivedAt <= 0 ||
    view.chainTime === null ||
    !Number.isSafeInteger(view.chainTime) ||
    view.chainTime <= 0 ||
    view.contextSlot === null ||
    !Number.isSafeInteger(view.contextSlot) ||
    view.contextSlot <= 0 ||
    now < view.receivedAt ||
    now - view.receivedAt > 30000 ||
    Math.floor(now / 1000) - view.chainTime > 90 ||
    view.chainTime - Math.floor(now / 1000) > 5
  ) {
    return emptyRoundView(market,"UNAVAILABLE");
  }

  return {
    ...view,
    ...SAFETY,
  };

}

export function roundDiscoveryMessage(
  view: RoundDiscoveryView
): string {

  switch (view.state) {

    case "LOADING":
      return "Checking Solana Devnet...";

    case "ROUND_NOT_FOUND":
      return "No active round discovered";

    case "ROUND_CANDIDATE_UNVERIFIED":
      return "Round awaiting verification";

    default:
      return "Round data unavailable";

  }

}

export function useRoundDiscovery(
  market: RoundMarket
): RoundDiscoveryView {

  const [view,setView] =
    useState<RoundDiscoveryView>(
      () => emptyRoundView(market,"LOADING")
    );

  const [clock,setClock] = useState(
    () => Date.now()
  );

  useEffect(() => {

    let active = true;

    let pending = false;

    let timer:
      ReturnType<typeof setTimeout> |
      undefined;

    let controller:
      AbortController | null = null;

    let lastContextSlot = 0;

    function publish(
      next: RoundDiscoveryView
    ) {

      if (!active) return;

      setClock(Date.now());
      setView(next);

    }

    publish(emptyRoundView(market,"LOADING"));

    function schedule(delay: number) {

      clearTimeout(timer);

      if (active && !document.hidden) {

        timer = setTimeout(
          () => void refresh(),
          delay
        );

      }

    }

    async function refresh() {

      if (
        !active ||
        pending ||
        document.hidden
      ) return;

      pending = true;

      const current = new AbortController();

      controller = current;

      const timeout = setTimeout(
        () => current.abort(),
        20000
      );

      try {

        const params =
          new URLSearchParams({market});

        const response = await fetch(
          "/api/devnet-v3/rounds?" +
            params.toString(),
          {
            method: "GET",
            cache: "no-store",
            signal: current.signal,
          }
        );

        if (!response.ok) {
          throw new Error("ROUND_REQUEST_FAILED");
        }

        const payload: unknown =
          await response.json();

        const receivedAt = Date.now();

        const validated =
          validateAutomaticRoundSnapshot(
            payload,
            market,
            Math.floor(receivedAt / 1000)
          );

        if (
          !active ||
          current.signal.aborted ||
          document.hidden
        ) {
          throw new Error("ROUND_REQUEST_INACTIVE");
        }

        if (
          validated.contextSlot <
          lastContextSlot
        ) {
          throw new Error("CHAIN_CONTEXT_REGRESSION");
        }

        lastContextSlot =
          validated.contextSlot;

        publish({
          market,
          state: validated.state,
          chainTime: validated.chainTime,
          contextSlot: validated.contextSlot,
          receivedAt,
          ...SAFETY,
        });

      } catch {

        publish(
          emptyRoundView(
            market,"UNAVAILABLE"
          )
        );

      } finally {

        clearTimeout(timeout);

        pending = false;

        if (controller === current) {
          controller = null;
        }

        schedule(
          current.signal.aborted
            ? 1000
            : 15000
        );

      }

    }

    function visibilityChanged() {

      clearTimeout(timer);

      if (document.hidden) {

        controller?.abort();

        publish(
          emptyRoundView(
            market,"UNAVAILABLE"
          )
        );

        return;

      }

      publish(
        emptyRoundView(market,"LOADING")
      );

      if (!pending) {
        void refresh();
      }

    }

    const tick = setInterval(
      () => setClock(Date.now()),
      1000
    );

    document.addEventListener(
      "visibilitychange",
      visibilityChanged
    );

    if (document.hidden) {

      publish(
        emptyRoundView(
          market,"UNAVAILABLE"
        )
      );

    } else {

      void refresh();

    }

    return () => {

      active = false;

      clearInterval(tick);

      clearTimeout(timer);

      controller?.abort();

      document.removeEventListener(
        "visibilitychange",
        visibilityChanged
      );

    };

  },[market]);

  return currentRoundView(
    market,
    view,
    clock
  );

}
