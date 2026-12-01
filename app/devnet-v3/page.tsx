"use client";

import { useEffect, useState } from "react";
import WalletPanel from "./wallet-panel";
import styles from "./devnet-v3.module.css";

import {
  MEMEDICTIONS_DEVNET as config,
  type MonetaryAsset,
} from "../../lib/memedictions-devnet-v3";

type DevnetStatus = {
  network: string;
  genesisVerified: boolean;
  infrastructureAvailable: boolean;

  programs: Array<{
    asset: string;
    address: string;
    executable: boolean;
  }>;

  mints: Array<{
    asset: string;
    address: string;
    valid: boolean;
    decimals: number;
  }>;

  safety: {
    monetaryOperationsEnabled: boolean;
    liveOracleValidated: boolean;
    mainnetEnabled: boolean;
  };

  mode: string;
};

const assets: MonetaryAsset[] = [
  "SOL",
  "USDC",
  "USDT",
];

export default function DevnetV3Page() {

  const [asset, setAsset] =
    useState<MonetaryAsset>("SOL");

  const [status, setStatus] =
    useState<DevnetStatus | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [refresh, setRefresh] =
    useState(0);

  useEffect(() => {

    const controller = new AbortController();

    let active = true;

    async function loadStatus() {

      setLoading(true);
      setError("");
      setStatus(null);

      try {

        const response = await fetch(
          "/api/devnet-v3/status",
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          throw new Error(
            "Devnet status unavailable"
          );
        }

        const data =
          await response.json() as DevnetStatus;

        if (
          data.network !== "devnet" ||
          data.genesisVerified !== true ||
          data.mode !== "READ_ONLY" ||
          data.safety?.monetaryOperationsEnabled !== false ||
          data.safety?.mainnetEnabled !== false ||
          data.safety?.liveOracleValidated !== false ||
          !Array.isArray(data.programs) ||
          !Array.isArray(data.mints)
        ) {

          throw new Error(
            "Unexpected network or safety configuration"
          );
        }

        if (active) {
          setStatus(data);
        }

      } catch {

        if (
          active &&
          !controller.signal.aborted
        ) {

          setError(
            "Unable to verify Devnet infrastructure."
          );
        }

      } finally {

        if (active) {
          setLoading(false);
        }

      }
    }

    void loadStatus();

    return () => {
      active = false;
      controller.abort();
    };

  }, [refresh]);

  const selected = config.assets[asset];

  const ready =
    status?.infrastructureAvailable === true;

  const verifiedPrograms =
    status?.programs.filter(
      p => p.executable
    ).length ?? 0;

  const verifiedMints =
    status?.mints.filter(
      m => m.valid
    ).length ?? 0;

  return (

    <main className={styles.shell}>

      <div className="mx-auto max-w-5xl px-5 py-10">

        <header className="mb-10 flex flex-wrap items-center justify-between gap-4">

          <div>

            <h1 className="text-3xl font-bold tracking-tight">
              MEMEDICTIONS
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              On-chain prediction markets
            </p>

          </div>

          <span className="rounded-full border border-emerald-700 bg-emerald-950 px-4 py-2 text-xs font-semibold text-emerald-300">
            SOLANA DEVNET V3
          </span>

        </header>

        <WalletPanel />

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">

          <p className="text-sm text-slate-400">
            Prediction market
          </p>

          <h2 className="mt-2 text-4xl font-bold">
            DOGE/USD
          </h2>

          <p className="mt-3 text-sm text-amber-300">
            Live price and round initialization pending.
          </p>

          <div className="mt-8">

            <h3 className="mb-3 text-sm font-semibold">
              Select currency
            </h3>

            <div className="grid grid-cols-3 gap-2">

              {assets.map((item) => (

                <button
                  key={item}
                  type="button"
                  aria-pressed={asset === item}
                  onClick={() => setAsset(item)}
                  className={
                    "rounded-xl border px-3 py-3 text-sm font-semibold transition " +
                    (asset === item
                      ? "border-emerald-500 bg-emerald-950 text-emerald-300"
                      : "border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500")
                  }
                >
                  {config.assets[item].symbol}
                </button>

              ))}

            </div>

          </div>

          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950 p-4">

            <p className="text-xs uppercase tracking-wide text-slate-400">
              Selected currency
            </p>

            <p className="mt-2 text-2xl font-bold">
              {selected.symbol}
            </p>

            <p className="mt-2 text-sm text-slate-400">
              {asset === "SOL"
                ? "Native SOL on Solana Devnet"
                : asset === "USDC"
                  ? "Circle USDC on Solana Devnet"
                  : "Experimental test token. Not issued by Tether."}
            </p>

            {selected.mint && (

              <p className="mt-3 break-all font-mono text-xs text-slate-500">
                Mint: {selected.mint}
              </p>

            )}

          </div>

          <div className="mt-8">

            <div className="mb-3 flex justify-between text-sm">

              <span>Round policy</span>

              <span className="text-slate-400">
                300 seconds
              </span>

            </div>

            <div className="flex overflow-hidden rounded-lg text-xs font-semibold">

              <div className="w-4/5 bg-emerald-800 p-3 text-center">
                240s · Predictions
              </div>

              <div className="w-1/5 bg-amber-800 p-3 text-center">
                60s · Lock
              </div>

            </div>

            <p className="mt-2 text-xs text-slate-500">
              Configured policy, not an active round.
            </p>

          </div>

          <div className="mt-7 grid grid-cols-2 gap-3">

            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-xl border border-emerald-900 bg-emerald-950 p-4 font-semibold text-emerald-700"
            >
              UP
            </button>

            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-xl border border-red-900 bg-red-950 p-4 font-semibold text-red-700"
            >
              DOWN
            </button>

          </div>

          <p className="mt-4 text-center text-sm text-amber-300">
            Monetary operations disabled until live oracle validation.
          </p>

        </section>

        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">

          <div className="flex flex-wrap items-center justify-between gap-3">

            <h2 className="text-lg font-semibold">
              Devnet infrastructure
            </h2>

            <button
              type="button"
              disabled={loading}
              onClick={() => setRefresh(n => n + 1)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-50"
            >
              {loading ? "Checking..." : "Refresh status"}
            </button>

          </div>

          <p className={
            "mt-3 text-sm " +
            (ready
              ? "text-emerald-400"
              : "text-amber-400")
          }>
            {loading
              ? "Verifying Solana Devnet..."
              : ready
                ? "Devnet infrastructure available"
                : error || "Infrastructure unavailable"}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-4">

            <div className="rounded-xl bg-slate-950 p-4">

              <p className="text-sm text-slate-400">
                Executable programs
              </p>

              <p className="mt-2 text-3xl font-bold">
                {verifiedPrograms}/4
              </p>

            </div>

            <div className="rounded-xl bg-slate-950 p-4">

              <p className="text-sm text-slate-400">
                Verified token mints
              </p>

              <p className="mt-2 text-3xl font-bold">
                {verifiedMints}/2
              </p>

            </div>

          </div>

          {status?.programs.map(p => (

            <div
              key={p.asset}
              className="mt-3 rounded-lg border border-slate-800 p-3"
            >

              <div className="flex justify-between gap-2">

                <span className="font-semibold">
                  {p.asset === "USDT"
                    ? "USDT Test"
                    : p.asset}
                </span>

                <span className={
                  p.executable
                    ? "text-emerald-400"
                    : "text-red-400"
                }>
                  {p.executable
                    ? "Executable"
                    : "Unavailable"}
                </span>

              </div>

              <a
                href={
                  "https://explorer.solana.com/address/" +
                  p.address +
                  "?cluster=devnet"
                }
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 block break-all font-mono text-xs text-slate-400"
              >
                {p.address}
              </a>

            </div>

          ))}

        </section>

        <footer className="mt-8 text-center text-xs text-slate-500">

          Devnet testing environment. No real funds.
          Mainnet is not enabled.

        </footer>

      </div>

    </main>

  );
}
