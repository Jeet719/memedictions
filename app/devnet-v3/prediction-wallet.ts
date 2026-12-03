import {
  validatePredictionBalance,
  type PredictionAsset,
} from "./prediction-balance";

type WalletView = {
  address: string | null;
  kind: string | null;
  loading: boolean;
  verified: boolean;
  checkedAt: unknown;
  amounts: {
    SOL: string;
    USDC: string;
    USDT: string;
  } | null;
};

function checkedAtMs(
  value: unknown
): number | null {

  if (typeof value === "number") {

    // Only millisecond timestamps.
    if (
      Number.isSafeInteger(value) &&
      value >= 1000000000000
    ) {
      return value;
    }

    return null;
  }

  if (typeof value === "string") {

    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z(?![\s\S])/.test(value)
    ) {
      return null;
    }

    const parsed = Date.parse(value);

    if (
      Number.isSafeInteger(parsed) &&
      parsed >= 1000000000000
    ) {

      const normalized =
        value.includes(".")
          ? value
          : value.replace("Z", ".000Z");

      if (
        new Date(parsed).toISOString() ===
        normalized
      ) {
        return parsed;
      }
    }
  }

  return null;
}

export function evaluateWalletPrediction(
  wallet: WalletView | null,
  asset: PredictionAsset,
  amount: string,
  nowMs: number
) {

  const address =
    wallet?.address ?? null;

  const timestamp =
    checkedAtMs(wallet?.checkedAt);

  const supportedWallet =
    wallet?.kind === "Phantom" ||
    wallet?.kind === "Solflare";

  const snapshot =
    wallet &&
    supportedWallet &&
    address &&
    wallet.amounts &&
    timestamp !== null
      ? {
          address,
          verified: wallet.verified,
          loading: wallet.loading,
          checkedAtMs: timestamp,
          amounts: wallet.amounts,
        }
      : null;

  const result = validatePredictionBalance(
    asset,
    amount,
    address,
    snapshot,
    nowMs
  );

  return {
    ...result,
    walletAddress: address,
    walletKind:
      supportedWallet ? wallet.kind : null,
    spendableBalanceVerified: false,
    liveWalletSessionVerified: false,
    monetaryOperationsEnabled: false,
    transactionAuthorized: false,
    signingAuthorized: false,
    broadcastAllowed: false,
  };
}
