import {
  PublicKey,
  type AccountInfo,
} from "@solana/web3.js";

import {
  programAddress,
  mintAddress,
} from "./memedictions-devnet-v3";

import {
  deriveMonetaryVault,
  deriveUsdtGuard,
  instructionDiscriminator,
} from "./memedictions-instructions-v3";

import {
  deriveSolRegistry,
} from "./memedictions-canonical-v3";

import {
  createHash,
} from "node:crypto";

import {
  encodeMonetaryU64,
} from "./memedictions-monetary-v3";

type StableAsset = "USDC" | "USDT";

type ChainAccount =
  AccountInfo<Buffer> | null;

const TOKEN = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);

function requireAccount(
  account: ChainAccount,
  owner: PublicKey,
  minimumLength: number
): Buffer {

  if (!account) {
    throw new Error("ACCOUNT_NOT_FOUND");
  }

  if (!account.owner.equals(owner)) {
    throw new Error("ACCOUNT_OWNER_MISMATCH");
  }

  if (account.executable) {
    throw new Error("UNEXPECTED_EXECUTABLE");
  }

  if (account.data.length < minimumLength) {
    throw new Error("INVALID_ACCOUNT_LENGTH");
  }

  return account.data;
}

function requireKey(
  data: Buffer,
  offset: number,
  expected: PublicKey,
  label: string
): void {

  const actual = new PublicKey(
    data.subarray(offset, offset + 32)
  );

  if (!actual.equals(expected)) {
    throw new Error(label);
  }
}

export function validateStableMint(
  asset: StableAsset,
  address: PublicKey,
  account: ChainAccount
): void {

  if (asset !== "USDC" && asset !== "USDT") {
    throw new Error("INVALID_STABLE_ASSET");
  }

  const mint = mintAddress(asset);

  if (!mint || !address.equals(mint)) {
    throw new Error("NON_CANONICAL_MINT");
  }

  const data = requireAccount(
    account, TOKEN, 82
  );

  if (data.length !== 82) {
    throw new Error("INVALID_MINT_LENGTH");
  }

  if (data[44] !== 6 || data[45] !== 1) {
    throw new Error("INVALID_MINT_STATE");
  }
}

export function validateStableTokenAccount(
  asset: StableAsset,
  authority: PublicKey,
  account: ChainAccount,
  minimumAmount: bigint
): bigint {

  if (asset !== "USDC" && asset !== "USDT") {
    throw new Error("INVALID_STABLE_ASSET");
  }

  if (
    typeof minimumAmount !== "bigint" ||
    minimumAmount < BigInt(0)
  ) {
    throw new Error("INVALID_MINIMUM_AMOUNT");
  }

  const mint = mintAddress(asset);

  if (!mint) {
    throw new Error("INVALID_MINT");
  }

  const data = requireAccount(
    account, TOKEN, 165
  );

  if (data.length !== 165) {
    throw new Error("INVALID_TOKEN_LENGTH");
  }

  requireKey(
    data, 0, mint,
    "TOKEN_MINT_MISMATCH"
  );

  requireKey(
    data, 32, authority,
    "TOKEN_AUTHORITY_MISMATCH"
  );

  if (data[108] !== 1) {
    throw new Error("TOKEN_NOT_TRANSFERABLE");
  }

  const amount =
    data.readBigUInt64LE(64);

  if (amount < minimumAmount) {
    throw new Error("INSUFFICIENT_TOKEN_BALANCE");
  }

  return amount;
}

export function validateStableVaultBinding(
  asset: StableAsset,
  round: PublicKey,
  vault: PublicKey,
  custody: PublicKey,
  account: ChainAccount
): void {

  if (asset !== "USDC" && asset !== "USDT") {
    throw new Error("INVALID_STABLE_ASSET");
  }

  if (!vault.equals(
    deriveMonetaryVault(asset, round)
  )) {
    throw new Error("NON_CANONICAL_VAULT");
  }

  const mint = mintAddress(asset);

  if (!mint) {
    throw new Error("INVALID_MINT");
  }

  const data = requireAccount(
    account,
    programAddress(asset),
    104
  );

  requireKey(
    data, 8, round,
    "VAULT_ROUND_MISMATCH"
  );

  requireKey(
    data, 40, mint,
    "VAULT_MINT_MISMATCH"
  );

  requireKey(
    data, 72, custody,
    "VAULT_CUSTODY_MISMATCH"
  );
}

export function validateUsdtGuard(
  vault: PublicKey,
  guard: PublicKey,
  account: ChainAccount
): void {

  if (!guard.equals(
    deriveUsdtGuard(vault)
  )) {
    throw new Error("NON_CANONICAL_GUARD");
  }

  const data = requireAccount(
    account,
    programAddress("USDT"),
    51
  );

  if (data.length !== 51) {
    throw new Error("INVALID_GUARD_LENGTH");
  }

  const discriminator = createHash("sha256")
    .update("account:UsdtEmergencyGuard")
    .digest()
    .subarray(0, 8);

  if (!data.subarray(0, 8).equals(discriminator)) {
    throw new Error("INVALID_GUARD_DISCRIMINATOR");
  }

  requireKey(
    data, 8, vault,
    "GUARD_VAULT_MISMATCH"
  );

  if (data[40] !== 0) {
    throw new Error("USDT_GUARD_PAUSED");
  }

  // Full temporal guard policy must still
  // be validated before admission.
}

export function readSolRegistryIndex(
  vault: PublicKey,
  registry: PublicKey,
  account: ChainAccount
): bigint {

  if (!registry.equals(
    deriveSolRegistry(vault)
  )) {
    throw new Error("NON_CANONICAL_REGISTRY");
  }

  const data = requireAccount(
    account,
    programAddress("SOL"),
    48
  );

  requireKey(
    data, 8, vault,
    "REGISTRY_VAULT_MISMATCH"
  );

  return data.readBigUInt64LE(40);
}

export function validateStableDepositAccounts(
  asset: StableAsset,
  round: PublicKey,
  user: PublicKey,
  vault: PublicKey,
  source: PublicKey,
  custody: PublicKey,
  amount: bigint,
  accounts: {
    mint: ChainAccount;
    vault: ChainAccount;
    source: ChainAccount;
    custody: ChainAccount;
    guard?: ChainAccount;
  }
): void {

  encodeMonetaryU64(amount);

  if (source.equals(custody)) {
    throw new Error("SOURCE_CUSTODY_COLLISION");
  }

  const mint = mintAddress(asset);

  if (!mint) {
    throw new Error("INVALID_MINT");
  }

  validateStableMint(
    asset, mint, accounts.mint
  );

  validateStableVaultBinding(
    asset, round, vault,
    custody, accounts.vault
  );

  validateStableTokenAccount(
    asset, user,
    accounts.source, amount
  );

  validateStableTokenAccount(
    asset, vault,
    accounts.custody, BigInt(0)
  );

  if (asset === "USDT") {
    validateUsdtGuard(
      vault,
      deriveUsdtGuard(vault),
      accounts.guard ?? null
    );
  }
}
