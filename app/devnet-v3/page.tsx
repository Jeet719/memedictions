"use client";

import RoundTimer from "./round-timer";
import {
  useRoundDiscovery,
} from "./use-round-discovery";

import { useEffect, useState } from "react";
import WalletPanel, {
  type WalletSnapshot,
} from "./wallet-panel";
import styles from "./devnet-v3.module.css";
import MarketChart from "./market-chart";
import PredictionForm from "./prediction-form";
import MyPredictions from "./my-predictions";
import HistoricalRound from "./historical-round";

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

  const [market, setMarket] =
    useState<"DOGE/USD" | "SOL/USD">("DOGE/USD");

  const roundView = useRoundDiscovery(market);

  const [walletSnapshot, setWalletSnapshot] =
    useState<WalletSnapshot | null>(null);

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

  const walletVerified =
    walletSnapshot?.verified === true &&
    !!walletSnapshot.address &&
    walletSnapshot.amounts !== null;

  const completedSteps =
    walletVerified ? 1 : 0;

  const progressPercent =
    completedSteps * 20;

  const selectedWalletBalance =
    walletVerified && walletSnapshot?.amounts
      ? walletSnapshot.amounts[asset] +
        " " + selected.symbol
      : walletSnapshot?.loading
        ? "Checking..."
        : "Not available";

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

    <main
      className={styles.shell}
      data-ui-release="rc510-b3-r1"
    >

      <div className="mx-auto max-w-5xl px-5 py-10">

        <header className={styles.brandHeader}>
          <div className={styles.brandIdentity}>
            <div className={styles.brandMark}
              aria-hidden="true">M</div>
            <strong>Memedictions</strong>
          </div>
          <span>SOLANA DEVNET V3</span>
        </header>

        <section className={styles.brandHero}>
          <div className={styles.heroContent}>
            <div className={styles.heroEyebrow}>
              BUILT ON SOLANA
            </div>

            <h1
              className={styles.wordmark}
              data-wordmark="complete"
            >
              Memedictions
            </h1>

            <h2>
              From meme culture to
              verifiable prediction markets.
            </h2>

            <p>
              Explore the next generation of
              on-chain prediction markets.
              Connect your wallet and inspect
              our Solana Devnet infrastructure.
            </p>

            <div className={styles.heroTags}>
              <span>NON-CUSTODIAL DESIGN</span>
              <span>PYTH INTEGRATION</span>
              <span>DEVNET PREVIEW</span>
            </div>

            <div className={styles.heroActions}>
              <a href="#wallet-connect"
                className={styles.heroButton}>
                Start testing →
              </a>

              <a
                href="https://faucet.solana.com/"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.secondaryAction}>
                Get Devnet SOL ↗
              </a>

              <a
                href="https://github.com/Jeet719/memedictions"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.secondaryAction}>
                View GitHub
              </a>
            </div>

            <p className={styles.heroNotice}>
              Read-only preview.
              Monetary operations are disabled.
            </p>
          </div>
        </section>

        <section
          className={styles.flowPanel}
          aria-label="Prediction test flow">

          <div className={styles.flowSteps}>

            {[
              ["01", "CONNECT"],
              ["02", "CREATE"],
              ["03", "PREDICT"],
              ["04", "WAIT & RESOLVE"],
              ["05", "RESULT & VERIFY"],
            ].map(([number, name]) => (
              <div key={number}
                className={styles.flowStep}
                data-complete={
                  number === "01" && walletVerified
                    ? "true"
                    : "false"
                }>
                <small>{number}</small>
                <strong>{name}</strong>
                <span className={styles.stepState}>
                  {number === "01"
                    ? walletVerified
                      ? "Verified"
                      : walletSnapshot?.loading
                        ? "Checking"
                        : "Connect wallet"
                    : "Pending"}
                </span>
              </div>
            ))}

          </div>

          <div className={styles.flowMetrics}>

            <div>
              <small>NETWORK</small>
              <strong>Solana Devnet</strong>
            </div>

            <div>
              <small>PROGRESS</small>
              <strong>
                {completedSteps}/5 steps
              </strong>
            </div>

            <div>
              <small>MARKET</small>
              <strong>{market}</strong>
            </div>

            <div>
              <small>WALLET BALANCE</small>
              <strong aria-live="polite">
                {selectedWalletBalance}
              </strong>
            </div>

          </div>

          <div className={styles.progressHeading}>
            <strong>TEST FLOW PROGRESS</strong>
            <span>{progressPercent}%</span>
          </div>

          <progress
            className={styles.flowProgress}
            value={completedSteps}
            max={5}
            aria-label="Completed prediction steps"
          />

          <p className={styles.flowNotice}>
            {walletVerified
              ? "Wallet and Devnet balances verified. "
              : "Connect a wallet to verify Devnet balances. "}
            Live round creation and monetary
            operations remain disabled.
            Displayed balances are not a
            spendable-balance guarantee.
          </p>

        </section>

        <div id="wallet-connect"
          className={styles.walletAnchor}>
          <WalletPanel
            onSnapshot={setWalletSnapshot}
          />
        </div>

        <section id="prediction-market" className="rounded-2xl border border-slate-800 bg-slate-900 p-6">

          <p className="text-sm text-slate-400">
            Prediction market
          </p>

          <div
            className={styles.marketSelector}
            aria-label="Select prediction market"
          >
            {(["DOGE/USD", "SOL/USD"] as const).map(item => (
              <button
                key={item}
                type="button"
                aria-pressed={market === item}
                onClick={() => setMarket(item)}
                className={styles.marketOption}
              >
                <span className={styles.tokenLogo}>
                  <img
                    src={
                      item === "DOGE/USD"
                        ? "/tokens/doge.png"
                        : "/tokens/sol.png"
                    }
                    alt=""
                    width={42}
                    height={42}
                  />
                </span>

                <span>
                  <strong>{item}</strong>
                  <small>
                    {item === "DOGE/USD"
                      ? "Dogecoin"
                      : "Solana"}
                  </small>
                </span>
              </button>
            ))}
          </div>

          <h2 className="mt-2 text-4xl font-bold">
            {market}
          </h2>

          <p className={styles.marketNotice}>
            {market === "SOL/USD"
              ? "SOL/USD preview. Live oracle integration and round validation pending."
              : "DOGE/USD preview. Live oracle validation pending."}
          </p>

          <p className="mt-3 text-sm text-amber-300">
            Read-only price feed. Round initialization pending.
          </p>

          <RoundTimer
            key={`timer-${market}`}
            market={market}
            view={roundView}
          />
          <MarketChart key={`chart-${market}`} market={market} />

          <PredictionForm
            key={`prediction-${market}`}
            market={market}
            wallet={walletSnapshot}
            roundView={roundView}
          />

        </section>

        <HistoricalRound />

        <MyPredictions wallet={walletSnapshot} />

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
