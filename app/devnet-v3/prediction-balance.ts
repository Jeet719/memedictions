export type PredictionAsset =
  "SOL" | "USDC" | "USDT";

const DECIMALS = {
  SOL: 9,
  USDC: 6,
  USDT: 6,
} as const;

const MAX_U64 =
  BigInt("18446744073709551615");

export const MAX_BALANCE_AGE_MS = 30000;

type BalanceSnapshot = {
  address: string;
  verified: boolean;
  loading: boolean;
  checkedAtMs: number;
  amounts: {
    SOL: string;
    USDC: string;
    USDT: string;
  };
};

function units(
  value: string,
  decimals: number
): bigint {

  if (
    typeof value !== "string" ||
    value.length > 32 ||
    !/^(0|[1-9][0-9]*)(\.[0-9]+)?(?![\s\S])/.test(value)
  ) {
    throw new Error("INVALID_DECIMAL");
  }

  const [whole, fraction = ""] =
    value.split(".");

  if (fraction.length > decimals) {
    throw new Error("INVALID_PRECISION");
  }

  const raw =
    BigInt(whole) *
      BigInt(10) ** BigInt(decimals) +
    BigInt(
      fraction.padEnd(decimals, "0")
    );

  if (raw > MAX_U64) {
    throw new Error("AMOUNT_OVERFLOW");
  }

  return raw;
}

function reject(code: string) {

  return {
    ok: false as const,
    code,
    amountRaw: null,
    observedBalanceRaw: null,
    monetaryOperationsEnabled: false,
    transactionAuthorized: false,
    signingAuthorized: false,
    broadcastAllowed: false,
  };
}

export function validatePredictionBalance(
  asset: PredictionAsset,
  amount: string,
  connectedAddress: string | null,
  snapshot: BalanceSnapshot | null,
  nowMs: number
) {

  if (
    asset !== "SOL" &&
    asset !== "USDC" &&
    asset !== "USDT"
  ) {
    return reject("INVALID_ASSET");
  }

  if (!connectedAddress) {
    return reject("WALLET_NOT_CONNECTED");
  }

  if (
    !snapshot ||
    snapshot.verified !== true ||
    snapshot.loading !== false
  ) {
    return reject("BALANCE_NOT_VERIFIED");
  }

  if (snapshot.address !== connectedAddress) {
    return reject("WALLET_SESSION_MISMATCH");
  }

  if (
    !Number.isSafeInteger(nowMs) ||
    nowMs <= 0 ||
    !Number.isSafeInteger(snapshot.checkedAtMs) ||
    snapshot.checkedAtMs <= 0 ||
    snapshot.checkedAtMs > nowMs ||
    nowMs - snapshot.checkedAtMs >
      MAX_BALANCE_AGE_MS
  ) {
    return reject("STALE_BALANCE");
  }

  const decimals = DECIMALS[asset];

  let requested: bigint;

  try {

    requested = units(amount, decimals);

    if (requested <= BigInt(0)) {
      return reject("ZERO_AMOUNT");
    }

  } catch {

    return reject("INVALID_AMOUNT");
  }

  let observed: bigint;

  try {

    observed = units(
      snapshot.amounts[asset],
      decimals
    );

  } catch {

    return reject("INVALID_BALANCE");
  }

  if (requested > observed) {
    return reject("INSUFFICIENT_BALANCE");
  }

  return {
    ok: true as const,
    code: "WITHIN_OBSERVED_BALANCE",
    amountRaw: requested.toString(),
    observedBalanceRaw: observed.toString(),
    asset,
    purpose: "READ_ONLY" as const,
    spendableBalanceVerified: false,
    monetaryOperationsEnabled: false,
    transactionAuthorized: false,
    signingAuthorized: false,
    broadcastAllowed: false,
  };
}
