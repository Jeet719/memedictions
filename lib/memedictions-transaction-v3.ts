import {
  PublicKey,
  Transaction,
} from "@solana/web3.js";

import {
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

import {
  parseMonetaryAmount,
} from "./memedictions-monetary-v3";

import {
  deriveSolCanonicalContext,
  deriveStableCanonicalContext,
  encodePredictionDirection,
} from "./memedictions-canonical-v3";

import {
  buildSolRegistration,
  buildSolPositionBalance,
  buildSolDeposit,
  buildSolPrediction,
  buildStableRegistration,
  buildStableDeposit,
  buildStablePrediction,
} from "./memedictions-builders-v3";

const PACKET_LIMIT = 1232;

// Deliberately synthetic blockhash.
// Never use this constructor for live submission.

const OFFLINE_BLOCKHASH =
  new PublicKey(
    Buffer.alloc(32, 42)
  ).toBase58();

type OfflineIntent = {
  asset: MonetaryAsset;
  round: PublicKey;
  user: PublicKey;
  direction: "UP" | "DOWN";
  amount: string;
  registryIndex?: bigint;
  source?: PublicKey;
  custody?: PublicKey;
};

export function buildOfflinePredictionTransaction(
  intent: OfflineIntent
) {

  if (
    intent.asset !== "SOL" &&
    intent.asset !== "USDC" &&
    intent.asset !== "USDT"
  ) {
    throw new Error("UNSUPPORTED_ASSET");
  }

  if (!PublicKey.isOnCurve(
    intent.user.toBytes()
  )) {
    throw new Error("INVALID_WALLET_SIGNER");
  }

  const amount = parseMonetaryAmount(
    intent.asset,
    intent.amount
  );

  const direction = encodePredictionDirection(
    intent.direction
  );

  const tx = new Transaction({
    feePayer: intent.user,
    recentBlockhash: OFFLINE_BLOCKHASH,
  });

  if (intent.asset === "SOL") {

    if (typeof intent.registryIndex !== "bigint") {
      throw new Error("REGISTRY_INDEX_REQUIRED");
    }

    if (intent.source || intent.custody) {
      throw new Error("UNEXPECTED_SPL_ACCOUNTS");
    }

    const c = deriveSolCanonicalContext(
      intent.round,
      intent.user,
      intent.registryIndex
    );

    tx.add(
      buildSolRegistration(c),
      buildSolPositionBalance(c),
      buildSolDeposit(c, amount),
      buildSolPrediction(c, direction, amount)
    );

  } else {

    if (!intent.source || !intent.custody) {
      throw new Error("SPL_ACCOUNTS_REQUIRED");
    }

    if (intent.registryIndex !== undefined) {
      throw new Error("UNEXPECTED_REGISTRY_INDEX");
    }

    const c = deriveStableCanonicalContext(
      intent.asset,
      intent.round,
      intent.user
    );

    tx.add(
      buildStableRegistration(
        intent.asset, c
      ),
      buildStableDeposit(
        intent.asset,
        {
          ...c,
          source: intent.source,
          custody: intent.custody,
        },
        amount
      ),
      buildStablePrediction(
        intent.asset,
        c,
        direction,
        amount
      )
    );
  }

  const message = tx.compileMessage();

  if (message.header.numRequiredSignatures !== 1) {
    throw new Error("INVALID_SIGNER_COUNT");
  }

  if (!message.accountKeys[0].equals(intent.user)) {
    throw new Error("INVALID_FEE_PAYER");
  }

  const bytes = tx.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  if (bytes.length > PACKET_LIMIT) {
    throw new Error("TRANSACTION_TOO_LARGE");
  }

  return {
    asset: intent.asset,
    amount: amount.toString(),
    direction,
    instructionCount: tx.instructions.length,
    message: tx.serializeMessage(),
    bytes,
    size: bytes.length,
    mode: "OFFLINE_FIXTURE_ONLY" as const,
    broadcastAllowed: false as const,
  };
}

export function verifyOfflineTransaction(
  intent: OfflineIntent,
  candidate: Buffer
): void {

  if (
    !Buffer.isBuffer(candidate) ||
    candidate.length === 0 ||
    candidate.length > PACKET_LIMIT
  ) {
    throw new Error("INVALID_TRANSACTION_SIZE");
  }

  const expected =
    buildOfflinePredictionTransaction(intent);

  const decoded = Transaction.from(candidate);

  if (decoded.signatures.length !== 1) {
    throw new Error("INVALID_SIGNER_COUNT");
  }

  if (decoded.signatures.some(
    entry => entry.signature !== null
  )) {
    throw new Error("UNEXPECTED_SIGNATURE");
  }

  if (!decoded.feePayer?.equals(intent.user)) {
    throw new Error("INVALID_FEE_PAYER");
  }

  if (
    decoded.recentBlockhash !== OFFLINE_BLOCKHASH
  ) {
    throw new Error("INVALID_OFFLINE_BLOCKHASH");
  }

  if (!decoded.serializeMessage().equals(
    expected.message
  )) {
    throw new Error("TRANSACTION_MESSAGE_MISMATCH");
  }

  if (!candidate.equals(expected.bytes)) {
    throw new Error("TRANSACTION_BYTES_MISMATCH");
  }
}
