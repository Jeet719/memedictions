"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import type {
  WalletSnapshot,
} from "./wallet-panel";

import {
  currentHistoryView,
  parseHistoryView,
  type HistoryView,
} from "./history-view";

type Props = {
  wallet: WalletSnapshot | null;
};

type QueryState = {
  loading: boolean;
  failed: boolean;
  view: HistoryView | null;
};

function WalletHistory({
  address,
}: {
  address: string;
}) {

  const [query,setQuery] =
    useState<QueryState>({
      loading:true,
      failed:false,
      view:null,
    });

  const [refresh,setRefresh] =
    useState(0);

  const [now,setNow] =
    useState(Date.now);

  const latestSlot = useRef(0);

  useEffect(() => {

    const timer = window.setInterval(
      () => setNow(Date.now()),
      1000
    );

    return () =>
      window.clearInterval(timer);

  }, []);

  useEffect(() => {

    let active = true;

    let pending:
      AbortController | null = null;

    let schedule:
      number | undefined;

    let deadline:
      number | undefined;

    function cancel() {

      pending?.abort();
      pending = null;

      window.clearTimeout(schedule);
      window.clearTimeout(deadline);

    }

    async function load() {

      if (
        !active ||
        pending ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      const controller =
        new AbortController();

      pending = controller;

      setQuery({
        loading:true,
        failed:false,
        view:null,
      });

      deadline = window.setTimeout(
        () => controller.abort(),
        60000
      );

      const ownsRequest = () =>
        active &&
        pending === controller;

      try {

        const response = await fetch(
          "/api/devnet-v3/history?wallet=" +
            encodeURIComponent(address),
          {
            method:"GET",
            cache:"no-store",
            credentials:"same-origin",
            redirect:"error",
            signal:controller.signal,
          }
        );

        if (!response.ok) {
          throw new Error("HISTORY_UNAVAILABLE");
        }

        const payload:unknown =
          await response.json();

        const receivedAt = Date.now();

        const result = parseHistoryView(
          payload,
          address,
          receivedAt
        );

        if (
          result.contextSlot <
            latestSlot.current
        ) {
          throw new Error("HISTORY_SLOT_REGRESSION");
        }

        if (
          ownsRequest() &&
          !controller.signal.aborted
        ) {

          latestSlot.current =
            result.contextSlot;

          setNow(receivedAt);

          setQuery({
            loading:false,
            failed:false,
            view:result,
          });

        }

      } catch {

        if (ownsRequest()) {

          setQuery({
            loading:false,
            failed:true,
            view:null,
          });

        }

      } finally {

        if (ownsRequest()) {

          window.clearTimeout(deadline);

          pending = null;

          if (controller.signal.aborted) {

            setQuery({
              loading:false,
              failed:true,
              view:null,
            });

          }

          if (
            document.visibilityState === "visible"
          ) {

            schedule = window.setTimeout(
              () => void load(),
              30000
            );

          }

        }

      }

    }

    function visibilityChanged() {

      cancel();

      setQuery({
        loading:true,
        failed:false,
        view:null,
      });

      if (
        document.visibilityState === "visible"
      ) {
        void load();
      }

    }

    document.addEventListener(
      "visibilitychange",
      visibilityChanged
    );

    void load();

    return () => {

      active = false;

      cancel();

      document.removeEventListener(
        "visibilitychange",
        visibilityChanged
      );

    };

  }, [address,refresh]);

  const view =
    currentHistoryView(
      query.view,
      address,
      now
    );

  return (

    <div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">

        <p className="break-all font-mono text-xs text-slate-400">
          {address}
        </p>

        <button
          type="button"
          disabled={query.loading}
          onClick={() => {

            setQuery({
              loading:true,
              failed:false,
              view:null,
            });

            setRefresh(n => n+1);

          }}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-50"
        >
          {query.loading
            ? "Checking..."
            : "Refresh history"}
        </button>

      </div>

      <div
        className="mt-5 grid grid-cols-2 gap-3"
        aria-live="polite"
      >

        <div className="rounded-xl bg-slate-950 p-4">

          <p className="text-sm text-slate-400">
            Observed positions
          </p>

          <p className="mt-2 text-3xl font-bold">
            {view ? view.discovered : "—"}
          </p>

        </div>

        <div className="rounded-xl bg-slate-950 p-4">

          <p className="text-sm text-slate-400">
            Verified positions
          </p>

          <p className="mt-2 text-3xl font-bold">
            {view ? view.verifiedPositions : "—"}
          </p>

        </div>

      </div>

      <div
        className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-5"
        role="status"
        aria-live="polite"
        data-history-state={
          query.loading
            ? "loading"
            : view
              ? view.state
              : "unavailable"
        }
      >

        {query.loading ? (

          <>

            <h3 className="font-semibold">
              Checking your predictions
            </h3>

            <p className="mt-2 text-sm text-slate-400">
              Reading finalized Solana Devnet accounts.
            </p>

          </>

        ) : !view ? (

          <>

            <h3 className="font-semibold text-amber-300">
              History unavailable
            </h3>

            <p className="mt-2 text-sm text-slate-400">
              {query.failed
                ? "Unable to retrieve a valid history response. Please retry."
                : "The previous observation has expired."}
            </p>

          </>

        ) : view.state ===
          "NO_MATCHING_POSITIONS_OBSERVED" ? (

          <>

            <h3 className="font-semibold">
              No matching positions observed
            </h3>

            <p className="mt-2 text-sm text-slate-400">
              No matching prediction accounts were found
              in the latest Devnet query. This does not
              establish a complete transaction history.
            </p>

          </>

        ) : (

          <>

            <h3 className="font-semibold text-amber-300">
              Positions require verification
            </h3>

            <p className="mt-2 text-sm text-slate-400">
              {view.discovered} matching accounts observed.
              Individual records remain withheld pending
              deployed-schema verification.
            </p>

            {view.unresolved > 0 && (

              <p className="mt-2 text-sm text-amber-300">
                Unresolved accounts: {view.unresolved}
              </p>

            )}

          </>

        )}

      </div>

      {view && (

        <p className="mt-3 break-all text-xs text-slate-500">
          Observed at {view.observedAt}
          {" · "}
          Context slot {view.contextSlot}
        </p>

      )}

    </div>

  );

}

export default function MyPredictions({
  wallet,
}: Props) {

  const address =
    wallet?.address &&
    (
      wallet.kind === "Phantom" ||
      wallet.kind === "Solflare"
    )
      ? wallet.address
      : "";

  return (

    <section
      id="my-predictions"
      aria-labelledby="history-heading"
      className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6"
    >

      <div className="flex flex-wrap items-center justify-between gap-3">

        <h2
          id="history-heading"
          className="text-xl font-semibold"
        >
          My Predictions
        </h2>

        <span className="rounded-full border border-violet-800 px-3 py-1 text-xs text-violet-300">
          DEVNET · READ ONLY
        </span>

      </div>

      <p className="mt-2 text-sm text-slate-400">
        Inspect prediction accounts associated
        with your connected wallet.
      </p>

      {address ? (

        <WalletHistory
          key={`${wallet?.kind}:${address}`}
          address={address}
        />

      ) : (

        <div
          data-history-state="disconnected"
          className="mt-5 rounded-xl border border-slate-800 bg-slate-950 p-5"
        >

          <h3 className="font-semibold">
            Connect your wallet
          </h3>

          <p className="mt-2 text-sm text-slate-400">
            Connect Phantom or Solflare to inspect
            your Devnet prediction accounts.
          </p>

          <a
            href="#wallet-connect"
            className="mt-4 inline-block text-sm font-semibold text-violet-300"
          >
            Go to wallet connection
          </a>

        </div>

      )}

      <p className="mt-4 text-xs text-slate-500">
        History may be incomplete. Outcomes, payouts
        and claims are not verified.
        Monetary operations remain disabled.
        No real funds.
      </p>

    </section>

  );

}
