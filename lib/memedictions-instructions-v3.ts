import {
  PublicKey,
} from "@solana/web3.js";

import {
  createHash,
} from "node:crypto";

import {
  programAddress,
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

import {
  encodeMonetaryU64,
} from "./memedictions-monetary-v3";

const U64_MAX =
  BigInt("18446744073709551615");

export function instructionDiscriminator(
  name: string
): Buffer {

  if (!/^[a-z][a-z0-9_]*$/.test(name)) {
    throw new Error("INVALID_INSTRUCTION_NAME");
  }

  return createHash("sha256")
    .update("global:" + name)
    .digest()
    .subarray(0, 8);
}

export function encodeRoundId(
  roundId: bigint
): Buffer {

  if (
    typeof roundId !== "bigint" ||
    roundId < BigInt(0) ||
    roundId > U64_MAX
  ) {
    throw new Error("INVALID_ROUND_ID");
  }

  const bytes = Buffer.alloc(8);

  bytes.writeBigUInt64LE(roundId);

  return bytes;
}

export function deriveCanonicalRound(
  creator: PublicKey,
  roundId: bigint
): PublicKey {

  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("pyth_round_v1"),
      creator.toBuffer(),
      encodeRoundId(roundId),
    ],
    programAddress("PYTH")
  )[0];

}

export function deriveCanonicalPolicy(
  round: PublicKey
): PublicKey {

  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("round_policy_v1"),
      round.toBuffer(),
    ],
    programAddress("PYTH")
  )[0];

}

export function deriveCanonicalResult(
  round: PublicKey
): PublicKey {

  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("round_result"),
      round.toBuffer(),
    ],
    programAddress("PYTH")
  )[0];

}

export function deriveMonetaryVault(
  asset: MonetaryAsset,
  round: PublicKey
): PublicKey {

  const seed =
    asset === "SOL"
      ? "round_vault_v3"
      : asset === "USDC"
        ? "usdc_vault_v3"
        : asset === "USDT"
          ? "usdt_vault_v5"
          : null;

  if (!seed) {
    throw new Error("UNSUPPORTED_ASSET");
  }

  return PublicKey.findProgramAddressSync(
    [
      Buffer.from(seed),
      round.toBuffer(),
    ],
    programAddress(asset)
  )[0];

}

export function deriveSolCustody(
  vault: PublicKey
): PublicKey {

  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("sol_custody"),
      vault.toBuffer(),
    ],
    programAddress("SOL")
  )[0];

}

export function deriveUsdtGuard(
  vault: PublicKey
): PublicKey {

  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("usdt_guard_v5"),
      vault.toBuffer(),
    ],
    programAddress("USDT")
  )[0];

}

export function encodeAmountInstruction(
  name: string,
  amount: bigint
): Buffer {

  return Buffer.concat([
    instructionDiscriminator(name),
    encodeMonetaryU64(amount),
  ]);

}
