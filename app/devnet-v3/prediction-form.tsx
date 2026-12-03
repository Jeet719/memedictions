"use client";

import {
  useEffect,
  useState,
} from "react";

import {
  evaluateWalletPrediction,
} from "./prediction-wallet";

import type {
  PredictionAsset,
} from "./prediction-balance";

import {
  getPredictionCostReference,
  evaluateReferencePredictionCosts,
  formatReferenceLamports,
} from "./prediction-cost-reference";

import type {
  RoundMarket,
} from "./round-timing";

import {
  roundDiscoveryMessage,
  type RoundDiscoveryView,
} from "./use-round-discovery";

type WalletView =
  Parameters<typeof evaluateWalletPrediction>[0];

import { MEMEDICTIONS_DEVNET as config } from "../../lib/memedictions-devnet-v3";

type Direction = "UP" | "DOWN";

const ASSETS: PredictionAsset[] = [
  "SOL", "USDC", "USDT"
];

const MESSAGES: Record<string, string> = {
  WALLET_NOT_CONNECTED:
    "Connect Phantom or Solflare.",

  BALANCE_NOT_VERIFIED:
    "Refresh your wallet balance.",

  WALLET_SESSION_MISMATCH:
    "Wallet session changed.",

  STALE_BALANCE:
    "Balance expired. Refresh your wallet.",

  INVALID_AMOUNT:
    "Enter a valid decimal amount.",

  ZERO_AMOUNT:
    "Enter an amount greater than zero.",

  INVALID_BALANCE:
    "Balance data unavailable.",

  INSUFFICIENT_BALANCE:
    "Insufficient observed balance.",

  WITHIN_OBSERVED_BALANCE:
    "Amount within observed balance. Fees not verified.",

  INVALID_ASSET:
    "Unsupported currency.",
};

export default function PredictionForm({
  market,
  wallet,
  roundView,
}: {
  market: RoundMarket;
  wallet: WalletView;
  roundView: RoundDiscoveryView;
}) {

  const sessionKey = JSON.stringify([
    market,
    wallet?.kind ?? null,
    wallet?.address ?? null,
  ]);

  return (
    <PredictionDraft
      key={sessionKey}
      market={market}
      wallet={wallet}
      roundView={roundView}
    />
  );
}

function PredictionDraft({
  market,
  wallet,
  roundView,
}: {
  market: RoundMarket;
  wallet: WalletView;
  roundView: RoundDiscoveryView;
}) {

  const matchingRound =
    roundView.market === market;

  const roundState = matchingRound
    ? roundView.state
    : "UNAVAILABLE";

  const roundMessage = matchingRound
    ? roundDiscoveryMessage(roundView)
    : "Round data unavailable";

  const [asset, setAsset] =
    useState<PredictionAsset>("SOL");

  const [amount, setAmount] =
    useState("");

  const [direction, setDirection] =
    useState<Direction | null>(null);

  const [now, setNow] =
    useState(0);

  useEffect(() => {

    setNow(Date.now());

    const tick = () =>
      setNow(Date.now());

    const timer = setInterval(tick, 1000);

    document.addEventListener(
      "visibilitychange", tick
    );

    window.addEventListener(
      "focus", tick
    );

    return () => {

      clearInterval(timer);

      document.removeEventListener(
        "visibilitychange", tick
      );

      window.removeEventListener(
        "focus", tick
      );
    };

  }, []);

  const validation =
    evaluateWalletPrediction(
      wallet,
      asset,
      amount,
      now
    );

  const observedBalance =
    wallet?.verified &&
    !wallet.loading &&
    validation.code !== "STALE_BALANCE" &&
    validation.code !== "BALANCE_NOT_VERIFIED"
      ? wallet.amounts?.[asset] ?? null
      : null;

  const costReference =
    getPredictionCostReference(asset);

  // Independently validate the SOL and asset
  // observations, including freshness.
  // A zero observed balance is valid data.

  const minimumSol =
    evaluateWalletPrediction(
      wallet,
      "SOL",
      "0.000000001",
      now
    );

  const minimumAsset =
    evaluateWalletPrediction(
      wallet,
      asset,
      asset === "SOL"
        ? "0.000000001"
        : "0.000001",
      now
    );

  const observedSolRaw =
    minimumSol.ok
      ? minimumSol.observedBalanceRaw
      : minimumSol.code ===
          "INSUFFICIENT_BALANCE"
        ? "0"
        : null;

  const observedAssetRaw =
    minimumAsset.ok
      ? minimumAsset.observedBalanceRaw
      : minimumAsset.code ===
          "INSUFFICIENT_BALANCE"
        ? "0"
        : null;

  const costEvaluation =
    validation.ok &&
    observedSolRaw !== null &&
    observedAssetRaw !== null
      ? evaluateReferencePredictionCosts(
          asset,
          validation.amountRaw,
          observedSolRaw,
          observedAssetRaw
        )
      : null;

  const overheadRaw =
    BigInt(
      costReference.conditionalOverheadLamports
    );

  let maximumEstimatedRaw: bigint | null = null;

  if (
    observedSolRaw !== null &&
    observedAssetRaw !== null
  ) {

    const sol = BigInt(observedSolRaw);

    maximumEstimatedRaw =
      sol < overheadRaw
        ? BigInt(0)
        : asset === "SOL"
          ? sol - overheadRaw
          : BigInt(observedAssetRaw);
  }

  function formatAssetRaw(
    raw: bigint
  ): string {

    const decimals =
      asset === "SOL" ? 9 : 6;

    const scale =
      BigInt(10) ** BigInt(decimals);

    return (
      String(raw / scale) + "." +
      String(raw % scale).padStart(
        decimals, "0"
      )
    );
  }

  const conditionalCostMessages:
    Record<string, string> = {

    INSUFFICIENT_SOL_FOR_COSTS:
      "Insufficient SOL for conditional costs.",

    INSUFFICIENT_SOL_AFTER_COSTS:
      "Amount exceeds balance after conditional costs.",

    INSUFFICIENT_ASSET_BALANCE:
      "Insufficient observed asset balance.",

    WITHIN_ESTIMATED_COST_LIMITS:
      "Within conditional cost limits. Execution not verified.",
  };

  const costMessage =
    observedSolRaw === null ||
    observedAssetRaw === null
      ? "Waiting for fresh verified balance observations."
      : observedAssetRaw === "0"
        ? "No observed balance for this asset."
        : observedSolRaw !== null &&
          BigInt(observedSolRaw) < overheadRaw
          ? "Insufficient SOL for conditional costs."
          : costEvaluation
            ? conditionalCostMessages[
                costEvaluation.code
              ] ?? "Conditional estimate unavailable."
            : "Enter a valid amount to estimate total costs.";

  function selectAsset(
    next: PredictionAsset
  ) {

    if (next === asset) return;

    setAsset(next);
    setAmount("");
    setDirection(null);
  }

  const message =
    !amount && validation.code ===
      "INVALID_AMOUNT"
        ? "Enter your prediction amount."
        : MESSAGES[validation.code] ??
          "Prediction unavailable.";

  return (
    <section
      data-prediction-form="v3"
      data-prediction-round-state={roundState}
      data-monetary-enabled="false"
      aria-label="Prediction preview"
      style={{
        border: "1px solid rgba(148,163,184,.2)",
        borderRadius: 16,
        background: "rgba(15,23,42,.75)",
        padding: 20,
        marginTop: 16,
        color: "#e2e8f0",
      }}
    >
      <div style={{
        fontSize: 12,
        letterSpacing: 2,
        color: "#94a3b8",
      }}>
        MAKE YOUR PREDICTION
      </div>

      <h3 style={{
        fontSize: 22,
        fontWeight: 800,
        marginTop: 6,
      }}>
        {market}
      </h3>

      <div
        role="status"
        data-round-binding="shared-read-only"
        style={{
          marginTop: 12,
          padding: 12,
          border: "1px solid #334155",
          borderRadius: 10,
          background: "#0b1220",
          fontSize: 12,
          color: "#fcd34d",
        }}
      >
        <strong>{roundMessage}</strong>

        <div style={{marginTop: 6}}>
          {matchingRound &&
           roundView.chainTime !== null
            ? "Solana clock observed."
            : "Awaiting chain clock."}
          {" "}Prediction execution disabled.
        </div>
      </div>

      <div style={{
        fontSize: 13,
        marginTop: 20,
        marginBottom: 10,
        color: "#94a3b8",
      }}>
        Choose your currency
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns:
          "repeat(3,minmax(0,1fr))",
        gap: 10,
      }}>
        {ASSETS.map(item => (

          <button
            key={item}
            type="button"
            aria-pressed={asset === item}
            onClick={() => selectAsset(item)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              flexWrap: "wrap",
              padding: "14px 8px",
              borderRadius: 12,
              border: asset === item
                ? "1px solid #a78bfa"
                : "1px solid #334155",
              background: asset === item
                ? "#40345f"
                : "#111827",
              color: "#e2e8f0",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <img
              src={`/tokens/${item.toLowerCase()}.png`}
              alt=""
              width={28}
              height={28}
              style={{
                width: 28,
                height: 28,
                objectFit: "contain",
              }}
            />

            {item}

          </button>
        ))}
      </div>

      <div style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 10,
        background: "#0b1220",
        fontSize: 12,
        color: "#94a3b8",
        overflowWrap: "anywhere",
      }}>
        {asset === "SOL"
          ? "Native SOL on Solana Devnet"
          : asset === "USDC"
            ? "Circle USDC on Solana Devnet"
            : "Experimental USDT on Solana Devnet"}

        {config.assets[asset].mint && (
          <div style={{ marginTop: 6, fontSize: 11 }}>
            Mint: {config.assets[asset].mint}
          </div>
        )}
      </div>

      {asset === "USDT" && (
        <p style={{
          fontSize: 11,
          color: "#fcd34d",
          marginTop: 8,
        }}>
          Experimental Devnet token.
          Not issued by Tether.
        </p>
      )}

      <label style={{
        display: "block",
        marginTop: 20,
        color: "#94a3b8",
        fontSize: 13,
      }}>
        Prediction amount

        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          maxLength={32}
          placeholder="0.00"
          value={amount}
          onChange={event =>
            setAmount(event.target.value)
          }
          style={{
            width: "100%",
            marginTop: 8,
            borderRadius: 10,
            padding: 14,
            background: "#0b1220",
            border: "1px solid #334155",
            color: "#f1f5f9",
            fontSize: 20,
          }}
        />

      </label>

      <div style={{
        marginTop: 8,
        fontSize: 12,
        color: "#94a3b8",
      }}>
        Observed balance:{" "}
        {observedBalance !== null
          ? `${observedBalance} ${asset}`
          : "Unavailable"}
      </div>

      <div
        role="status"
        data-balance-validation={validation.code}
        style={{
          marginTop: 8,
          fontSize: 12,
          color: validation.ok
            ? "#6ee7b7"
            : "#fcd34d",
        }}
      >
        {message}
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 12,
        marginTop: 20,
      }}>

        {(["UP", "DOWN"] as const).map(item => (

          <button
            key={item}
            type="button"
            aria-pressed={direction === item}
            onClick={() => setDirection(item)}
            style={{
              padding: 20,
              borderRadius: 12,
              fontSize: 20,
              fontWeight: 800,
              cursor: "pointer",
              color: item === "UP"
                ? "#6ee7b7"
                : "#fda4af",
              background: item === "UP"
                ? "#123e30"
                : "#45202c",
              border: direction === item
                ? `2px solid ${
                    item === "UP"
                      ? "#34d399"
                      : "#fb7185"
                  }`
                : "2px solid transparent",
            }}
          >

            {item === "UP" ? "↑ UP" : "↓ DOWN"}

          </button>
        ))}

      </div>

      <div style={{
        marginTop: 20,
        padding: 15,
        borderRadius: 10,
        background: "#0b1220",
        fontSize: 13,
        lineHeight: 2,
      }}>

        <div>Market: {market}</div>

        <div>
          Direction: {direction ?? "Not selected"}
        </div>

        <div>
          Amount: {amount || "—"} {asset}
        </div>

        <div>
          Network: Solana Devnet
        </div>

        <div
          data-prediction-cost-reference="historical"
          data-cost-validation={
            costEvaluation?.code ??
            "COST_ESTIMATE_UNAVAILABLE"
          }
          style={{
            borderTop: "1px solid #334155",
            marginTop: 10,
            paddingTop: 10,
            overflowWrap: "anywhere",
          }}
        >

          <div style={{
            color: "#c4b5fd",
            fontWeight: 700,
            marginBottom: 8,
          }}>
            Conditional cost estimate
          </div>

          <div>
            Network fee reference:{" "}
            {formatReferenceLamports(
              costReference.feeLamports
            )} SOL
          </div>

          <div>
            Account rent reference:{" "}
            {formatReferenceLamports(
              costReference.accountRentLamports
            )} SOL
          </div>

          <div>
            Additional SOL required:{" "}
            {formatReferenceLamports(
              costReference.conditionalOverheadLamports
            )} SOL
          </div>

          <div>
            Estimated maximum from observed balance:{" "}
            {maximumEstimatedRaw !== null
              ? `${formatAssetRaw(
                  maximumEstimatedRaw
                )} ${asset}`
              : "Unavailable"}
          </div>

          <div style={{
            borderTop: "1px solid #334155",
            marginTop: 10,
            paddingTop: 10,
            fontWeight: 700,
          }}>
            Total estimated SOL required:{" "}
            {costEvaluation?.ok
              ? `${formatReferenceLamports(
                  costEvaluation.totalSolRequiredLamports
                )} SOL`
              : "Unavailable"}
          </div>

          {asset !== "SOL" && (
            <div>
              Plus prediction amount in {asset}.
            </div>
          )}

          <div>
            Estimated remaining SOL:{" "}
            {costEvaluation?.ok
              ? `${formatReferenceLamports(
                  costEvaluation.remainingSolLamports
                )} SOL`
              : "Unavailable"}
          </div>

          {asset !== "SOL" && (
            <div>
              Estimated remaining {asset}:{" "}
              {costEvaluation?.ok
                ? `${formatAssetRaw(
                    BigInt(
                      costEvaluation.remainingAssetRaw
                    )
                  )} ${asset}`
                : "Unavailable"}
            </div>
          )}

          <div
            role="status"
            style={{
              marginTop: 8,
              color: costEvaluation?.ok
                ? "#6ee7b7"
                : "#fcd34d",
            }}
          >
            {costMessage}
          </div>

          <div style={{
            color: "#94a3b8",
            fontSize: 11,
            lineHeight: 1.6,
            marginTop: 8,
          }}>
            Historical Devnet reference: 2026-12-02.
            Assumes first prediction and new user
            accounts. Not a live quote.
            Token totals may include unusable accounts.
          </div>

        </div>

        <div style={{
          color: "#fcd34d",
          fontSize: 12,
          marginTop: 8,
        }}>
          Transaction fees: Not verified for execution
        </div>

        <div style={{
          color: "#fcd34d",
          fontSize: 12,
        }}>
          Spendable balance: Not verified
        </div>

      </div>

      <button
        type="button"
        disabled
        style={{
          width: "100%",
          marginTop: 16,
          padding: 15,
          borderRadius: 10,
          border: "1px solid #334155",
          background: "#1e293b",
          color: "#94a3b8",
          fontWeight: 700,
          cursor: "not-allowed",
        }}
      >
        {roundState === "LOADING"
          ? "Checking rounds..."
          : roundState === "ROUND_NOT_FOUND"
            ? "No active round"
            : roundState ===
                "ROUND_CANDIDATE_UNVERIFIED"
              ? "Round awaiting verification"
              : "Round unavailable"}
      </button>

      <p style={{
        marginTop: 10,
        fontSize: 11,
        color: "#64748b",
      }}>
        Read-only prediction preview.
        Signing and broadcasting are disabled.
      </p>

    </section>
  );
}
