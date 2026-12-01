import {
  PublicKey,
} from "@solana/web3.js";

import {
  programAddress,
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

import {
  deriveMonetaryVault,
  encodeRoundId,
} from "./memedictions-instructions-v3";

function pda(
  asset: MonetaryAsset,
  seeds: Buffer[]
): PublicKey {

  return PublicKey.findProgramAddressSync(
    seeds,
    programAddress(asset)
  )[0];
}

export function deriveUserMonetaryAccounts(
  asset: MonetaryAsset,
  round: PublicKey,
  user: PublicKey
) {

  const vault = deriveMonetaryVault(
    asset, round
  );

  const derive = (seed: string) => pda(
    asset,
    [
      Buffer.from(seed),
      vault.toBuffer(),
      user.toBuffer(),
    ]
  );

  const recordSeed =
    asset === "SOL"
      ? "deposit_record"
      : asset === "USDC"
        ? "usdc_record"
        : "usdt_record";

  const positionSeed =
    asset === "SOL"
      ? "sol_position"
      : asset === "USDC"
        ? "usdc_position"
        : "usdt_position";

  return {
    vault,
    record: derive(recordSeed),
    position: derive(positionSeed),
  };
}

export function deriveSolRegistry(
  vault: PublicKey
): PublicKey {

  return pda("SOL", [
    Buffer.from("depositor_registry"),
    vault.toBuffer(),
  ]);
}

export function deriveSolPool(
  vault: PublicKey
): PublicKey {

  return pda("SOL", [
    Buffer.from("settlement_pool"),
    vault.toBuffer(),
  ]);
}

export function deriveSolPositionBalance(
  vault: PublicKey,
  user: PublicKey
): PublicKey {

  return pda("SOL", [
    Buffer.from("position_balance"),
    vault.toBuffer(),
    user.toBuffer(),
  ]);
}

export function deriveSolDepositorIndex(
  vault: PublicKey,
  index: bigint
): PublicKey {

  return pda("SOL", [
    Buffer.from("depositor_index"),
    vault.toBuffer(),
    encodeRoundId(index),
  ]);
}

export function deriveSolCanonicalContext(
  round: PublicKey,
  user: PublicKey,
  index: bigint
) {

  const {
    vault,
    record,
    position,
  } = deriveUserMonetaryAccounts(
    "SOL", round, user
  );

  return {
    round,
    user,
    record,
    position,
    registry: deriveSolRegistry(vault),
    pool: deriveSolPool(vault),
    lock: deriveSolPositionBalance(
      vault, user
    ),
    index: deriveSolDepositorIndex(
      vault, index
    ),
    registryIndex: index,
  };
}

export function deriveStableCanonicalContext(
  asset: "USDC" | "USDT",
  round: PublicKey,
  user: PublicKey
) {

  if (asset !== "USDC" && asset !== "USDT") {
    throw new Error("INVALID_STABLE_ASSET");
  }

  const {
    record,
    position,
  } = deriveUserMonetaryAccounts(
    asset, round, user
  );

  return {
    round,
    user,
    record,
    position,
  };
}

export function assertCanonicalAddress(
  actual: PublicKey,
  expected: PublicKey,
  label: string
): void {

  if (!actual.equals(expected)) {
    throw new Error(
      "NON_CANONICAL_" + label
    );
  }
}

export function encodePredictionDirection(
  direction: "UP" | "DOWN"
): 1 | 2 {

  if (direction === "UP") return 1;

  if (direction === "DOWN") return 2;

  throw new Error("INVALID_DIRECTION");
}

export function oracleOutcomeToDirection(
  outcome: number
): 1 | 2 | null {

  if (outcome === 0) return 1;

  if (outcome === 1) return 2;

  if (outcome === 2) return null;

  throw new Error("INVALID_ORACLE_OUTCOME");
}
