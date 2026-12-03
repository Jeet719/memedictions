import { createHash } from "node:crypto";

import {
  PublicKey,
} from "@solana/web3.js";

import {
  programAddress,
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

import {
  formatMonetaryAmount,
} from "./memedictions-monetary-v3";

import {
  deriveUserMonetaryAccounts,
} from "./memedictions-canonical-v3";

type Account = {
  owner: PublicKey;
  executable: boolean;
  data: Buffer;
};

const LAYOUTS = {
  SOL: {
    name: "PredictionPosition",
    seed: "sol_position",
    length: 91,
    statusOffset: 89,
    bumpOffset: 90,
  },

  USDC: {
    name: "UsdcPredictionPosition",
    seed: "usdc_position",
    length: 91,
    statusOffset: 89,
    bumpOffset: 90,
  },

  USDT: {
    name: "UsdtPredictionPosition",
    seed: "usdt_position",
    length: 91,
    statusOffset: 89,
    bumpOffset: 90,
  },
} as const;

function layoutFor(asset: MonetaryAsset) {

  if (
    asset !== "SOL" &&
    asset !== "USDC" &&
    asset !== "USDT"
  ) {
    throw new Error("UNSUPPORTED_HISTORY_ASSET");
  }

  return LAYOUTS[asset];

}

export function positionDiscriminator(
  asset: MonetaryAsset
): Buffer {

  return createHash("sha256")
    .update("account:" + layoutFor(asset).name)
    .digest()
    .subarray(0,8);

}

export function decodePositionCandidate(
  asset: MonetaryAsset,
  address: PublicKey,
  account: Account,
  expectedUser: PublicKey
) {

  const layout = layoutFor(asset);

  const program = programAddress(asset);

  if (
    !account.owner.equals(program) ||
    account.executable
  ) {
    throw new Error("INVALID_POSITION_OWNER");
  }

  const d = account.data;

  // Source-derived layout, not yet
  // independently verified against
  // populated deployed accounts.

  if (
    !Buffer.isBuffer(d) ||
    d.length !== layout.length
  ) {
    throw new Error("INVALID_POSITION_LENGTH");
  }

  if (
    !d.subarray(0,8)
      .equals(positionDiscriminator(asset))
  ) {
    throw new Error("INVALID_POSITION_DISCRIMINATOR");
  }

  const vault = new PublicKey(
    d.subarray(8,40)
  );

  const user = new PublicKey(
    d.subarray(40,72)
  );

  if (
    !user.equals(expectedUser) ||
    !PublicKey.isOnCurve(user.toBytes())
  ) {
    throw new Error("POSITION_WALLET_MISMATCH");
  }

  if (
    PublicKey.isOnCurve(vault.toBytes())
  ) {
    throw new Error("INVALID_POSITION_VAULT");
  }

  const directionRaw = d[72];

  if (
    directionRaw !== 1 &&
    directionRaw !== 2
  ) {
    throw new Error("INVALID_POSITION_DIRECTION");
  }

  const amount = d.readBigUInt64LE(73);

  if (amount === BigInt(0)) {
    throw new Error("ZERO_POSITION_AMOUNT");
  }

  const offset =
    d.readBigUInt64LE(81).toString();

  const statusRaw = d[layout.statusOffset];

  const bump = d[layout.bumpOffset];

  const [expected,expectedBump] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from(layout.seed),
        vault.toBuffer(),
        user.toBuffer(),
      ],
      program
    );

  if (
    !address.equals(expected) ||
    bump !== expectedBump
  ) {
    throw new Error("NON_CANONICAL_POSITION");
  }

  return {
    asset,
    address: address.toBase58(),
    vault: vault.toBase58(),
    wallet: user.toBase58(),

    direction: directionRaw === 1
      ? "UP" as const
      : "DOWN" as const,

    amountRaw: amount.toString(),

    amount: formatMonetaryAmount(
      asset,amount
    ),

    offsetRaw: offset,

    statusRaw,
    bump,

    state: "POSITION_CANDIDATE_UNVERIFIED" as const,

    purpose: "READ_ONLY" as const,

    deployedSchemaVerified: false as const,
    roundBindingVerified: false as const,
    outcomeVerified: false as const,
    payoutVerified: false as const,
    monetaryOperationsEnabled: false as const,
    settlementAuthorized: false as const,
    signingAuthorized: false as const,
    broadcastAllowed: false as const,
    mainnetEnabled: false as const,
  };

}

export function bindPositionCandidateToRound(
  asset: MonetaryAsset,
  address: PublicKey,
  account: Account,
  user: PublicKey,
  roundAddress: PublicKey
) {

  if (
    PublicKey.isOnCurve(roundAddress.toBytes())
  ) {
    throw new Error("INVALID_ROUND_ADDRESS");
  }

  const position = decodePositionCandidate(
    asset,address,account,user
  );

  const expected =
    deriveUserMonetaryAccounts(
      asset,
      roundAddress,
      user
    );

  if (
    position.vault !==
      expected.vault.toBase58() ||
    position.address !==
      expected.position.toBase58()
  ) {
    throw new Error("POSITION_ROUND_MISMATCH");
  }

  return {
    ...position,

    candidateRound:
      roundAddress.toBase58(),

    canonicalRoundDerivationMatched:
      true as const,

    // The round and vault accounts still
    // need independent verification.

    roundBindingVerified:
      false as const,
  };

}
