import {
  PublicKey,
} from "@solana/web3.js";

import {
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

import {
  parseMonetaryAmount,
  formatMonetaryAmount,
} from "./memedictions-monetary-v3";

import {
  encodePredictionDirection,
} from "./memedictions-canonical-v3";

export class IntentError extends Error {}

function reject(code: string): never {
  throw new IntentError(code);
}

function canonicalKey(
  value: unknown,
  label: string
): PublicKey {

  if (
    typeof value !== "string" ||
    value.length < 32 ||
    value.length > 44
  ) {
    return reject("INVALID_" + label);
  }

  try {

    const key = new PublicKey(value);

    if (key.toBase58() !== value) {
      return reject("INVALID_" + label);
    }

    return key;

  } catch {

    return reject("INVALID_" + label);

  }
}

export function validatePredictionIntent(
  input: unknown
) {

  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return reject("INVALID_INTENT");
  }

  const body =
    input as Record<string, unknown>;

  const allowed = [
    "network",
    "asset",
    "wallet",
    "round",
    "direction",
    "amount",
  ];

  const keys = Object.keys(body);

  if (
    keys.length !== allowed.length ||
    keys.some(key => !allowed.includes(key))
  ) {
    return reject("INVALID_INTENT_FIELDS");
  }

  if (body.network !== "devnet") {
    return reject("INVALID_NETWORK");
  }

  if (
    body.asset !== "SOL" &&
    body.asset !== "USDC" &&
    body.asset !== "USDT"
  ) {
    return reject("UNSUPPORTED_ASSET");
  }

  const asset: MonetaryAsset = body.asset;

  const wallet =
    canonicalKey(body.wallet, "WALLET");

  const round =
    canonicalKey(body.round, "ROUND");

  if (!PublicKey.isOnCurve(
    wallet.toBytes()
  )) {
    return reject("INVALID_WALLET_SIGNER");
  }

  if (PublicKey.isOnCurve(
    round.toBytes()
  )) {
    return reject("INVALID_ROUND_PDA");
  }

  if (
    body.direction !== "UP" &&
    body.direction !== "DOWN"
  ) {
    return reject("INVALID_DIRECTION");
  }

  if (typeof body.amount !== "string") {
    return reject("INVALID_AMOUNT");
  }

  let amount: bigint;

  try {

    amount = parseMonetaryAmount(
      asset,
      body.amount
    );

  } catch {

    return reject("INVALID_AMOUNT");

  }

  return {
    network: "devnet" as const,
    asset,
    wallet: wallet.toBase58(),
    round: round.toBase58(),
    direction: body.direction,
    monetaryDirection:
      encodePredictionDirection(body.direction),
    amount: formatMonetaryAmount(
      asset, amount
    ),
    baseUnits: amount.toString(),
  };
}
