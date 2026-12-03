import type {
  PredictionAsset,
} from "./prediction-balance";

const MAX_U64 = BigInt("18446744073709551615");

export type PredictionCostInput = {
  asset: PredictionAsset;
  amountRaw: string;
  observedSolLamports: string;
  observedAssetRaw: string;

  feeLamports: string | null;
  accountRentLamports: string | null;
};

function raw(value: unknown): bigint {

  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]{0,19})(?![\s\S])/.test(value)
  ) {
    throw new Error("INVALID_RAW_AMOUNT");
  }

  const parsed = BigInt(value);

  if (parsed > MAX_U64) {
    throw new Error("U64_OVERFLOW");
  }

  return parsed;
}

const safety = {
  purpose: "READ_ONLY" as const,
  feeVerified: false,
  accountRentVerified: false,
  spendableBalanceVerified: false,
  monetaryOperationsEnabled: false,
  transactionAuthorized: false,
  signingAuthorized: false,
  broadcastAllowed: false,
};

function reject(code: string) {

  return {
    ...safety,
    ok: false as const,
    code,
    totalSolRequiredLamports: null,
    remainingSolLamports: null,
    remainingAssetRaw: null,
    maximumEstimatedPredictionRaw: null,
  };
}

export function evaluatePredictionCosts(
  input: PredictionCostInput
) {

  if (
    !input ||
    (
      input.asset !== "SOL" &&
      input.asset !== "USDC" &&
      input.asset !== "USDT"
    )
  ) {
    return reject("INVALID_ASSET");
  }

  let amount: bigint;
  let sol: bigint;
  let assetBalance: bigint;

  try {

    amount = raw(input.amountRaw);

    sol = raw(input.observedSolLamports);

    assetBalance = raw(
      input.observedAssetRaw
    );

  } catch {

    return reject("INVALID_MONETARY_INPUT");

  }

  if (amount === BigInt(0)) {
    return reject("ZERO_AMOUNT");
  }

  if (
    input.asset === "SOL" &&
    sol !== assetBalance
  ) {
    return reject("INCONSISTENT_SOL_BALANCE");
  }

  if (
    input.feeLamports === null ||
    input.accountRentLamports === null
  ) {
    return reject("TRANSACTION_COSTS_UNAVAILABLE");
  }

  let fee: bigint;
  let rent: bigint;

  try {

    fee = raw(input.feeLamports);
    rent = raw(input.accountRentLamports);

  } catch {

    return reject("INVALID_TRANSACTION_COSTS");

  }

  if (fee === BigInt(0)) {
    return reject("INVALID_TRANSACTION_FEE");
  }

  const overhead = fee + rent;

  if (overhead > MAX_U64) {
    return reject("COST_OVERFLOW");
  }

  if (sol < overhead) {
    return reject("INSUFFICIENT_SOL_FOR_COSTS");
  }

  const requiredSol =
    input.asset === "SOL"
      ? amount + overhead
      : overhead;

  if (requiredSol > MAX_U64) {
    return reject("COST_OVERFLOW");
  }

  if (amount > assetBalance) {
    return reject("INSUFFICIENT_ASSET_BALANCE");
  }

  if (requiredSol > sol) {
    return reject("INSUFFICIENT_SOL_AFTER_COSTS");
  }

  const remainingSol =
    sol - requiredSol;

  const remainingAsset =
    input.asset === "SOL"
      ? remainingSol
      : assetBalance - amount;

  const maximumEstimatedPrediction =
    input.asset === "SOL"
      ? sol - overhead
      : assetBalance;

  return {
    ...safety,
    ok: true as const,
    code: "WITHIN_ESTIMATED_COST_LIMITS",

    feeLamports: fee.toString(),
    accountRentLamports: rent.toString(),

    totalSolRequiredLamports:
      requiredSol.toString(),

    remainingSolLamports:
      remainingSol.toString(),

    remainingAssetRaw:
      remainingAsset.toString(),

    maximumEstimatedPredictionRaw:
      maximumEstimatedPrediction.toString(),
  };
}
