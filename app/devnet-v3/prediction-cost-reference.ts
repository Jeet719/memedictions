import type {
  PredictionAsset,
} from "./prediction-balance";

import {
  evaluatePredictionCosts,
} from "./prediction-costs";

const REFERENCES = Object.freeze({

  SOL: Object.freeze({
    feeLamports: "5000",
    accountRentLamports: "2199050",
    accountCount: 4,
    instructionCount: 4,
    contextSlot: 528802448,
  }),

  USDC: Object.freeze({
    feeLamports: "5000",
    accountRentLamports: "1122700",
    accountCount: 2,
    instructionCount: 3,
    contextSlot: 528802451,
  }),

  USDT: Object.freeze({
    feeLamports: "5000",
    accountRentLamports: "1122700",
    accountCount: 2,
    instructionCount: 3,
    contextSlot: 528802452,
  }),

});

const safety = Object.freeze({
  network: "devnet" as const,
  mode: "HISTORICAL_CONDITIONAL" as const,
  source: "RC5.12-E6" as const,
  quoteDate: "2026-12-02",
  liveQuote: false as const,
  feeVerified: false as const,
  accountRentVerified: false as const,
  activeRoundVerified: false as const,
  spendableBalanceVerified: false as const,
  monetaryOperationsEnabled: false as const,
  signingAuthorized: false as const,
  broadcastAllowed: false as const,
});

export function getPredictionCostReference(
  asset: PredictionAsset
) {

  if (
    asset !== "SOL" &&
    asset !== "USDC" &&
    asset !== "USDT"
  ) {
    throw new Error("INVALID_ASSET");
  }

  const reference = REFERENCES[asset];

  const overhead =
    BigInt(reference.feeLamports) +
    BigInt(reference.accountRentLamports);

  return {
    ...reference,
    ...safety,

    asset,

    conditionalOverheadLamports:
      overhead.toString(),
  };
}

export function evaluateReferencePredictionCosts(
  asset: PredictionAsset,
  amountRaw: string,
  observedSolLamports: string,
  observedAssetRaw: string
) {

  const reference =
    getPredictionCostReference(asset);

  const evaluation =
    evaluatePredictionCosts({

      asset,
      amountRaw,
      observedSolLamports,
      observedAssetRaw,

      feeLamports:
        reference.feeLamports,

      accountRentLamports:
        reference.accountRentLamports,

    });

  return {
    ...evaluation,
    ...safety,
    reference,
  };
}

export function formatReferenceLamports(
  raw: string
): string {

  if (
    typeof raw !== "string" ||
    !/^(0|[1-9][0-9]{0,19})(?![\s\S])/.test(raw)
  ) {
    throw new Error("INVALID_LAMPORTS");
  }

  const value = BigInt(raw);

  const maximum =
    BigInt("18446744073709551615");

  if (value > maximum) {
    throw new Error("LAMPORTS_OVERFLOW");
  }

  const scale = BigInt(1000000000);

  return (
    String(value / scale) + "." +
    String(value % scale).padStart(9, "0")
  );
}
