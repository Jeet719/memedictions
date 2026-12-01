import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";

import {
  programAddress,
  mintAddress,
} from "./memedictions-devnet-v3";

import {
  encodeMonetaryU64,
} from "./memedictions-monetary-v3";

import {
  instructionDiscriminator,
  deriveCanonicalPolicy,
  deriveMonetaryVault,
  deriveSolCustody,
  deriveUsdtGuard,
  encodeAmountInstruction,
} from "./memedictions-instructions-v3";

import {
  deriveUserMonetaryAccounts,
  deriveSolCanonicalContext,
  assertCanonicalAddress,
} from "./memedictions-canonical-v3";

const SYS = SystemProgram.programId;

const TOKEN = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);

type StableAsset = "USDC" | "USDT";

type Context = {
  round: PublicKey;
  user: PublicKey;
  record: PublicKey;
};

type SolContext = Context & {
  registryIndex: bigint;
  registry: PublicKey;
  index: PublicKey;
  lock: PublicKey;
  pool: PublicKey;
  position: PublicKey;
};

type StableContext = Context & {
  source: PublicKey;
  custody: PublicKey;
};

function R(pubkey: PublicKey): AccountMeta {
  return {
    pubkey,
    isSigner: false,
    isWritable: false,
  };
}

function W(pubkey: PublicKey): AccountMeta {
  return {
    pubkey,
    isSigner: false,
    isWritable: true,
  };
}

function S(pubkey: PublicKey): AccountMeta {
  return {
    pubkey,
    isSigner: true,
    isWritable: true,
  };
}

function instruction(
  asset: "SOL" | StableAsset,
  keys: AccountMeta[],
  data: Buffer
): TransactionInstruction {

  const distinct = new Set(
    keys.map(k => k.pubkey.toBase58())
  );

  if (distinct.size !== keys.length) {
    throw new Error("DUPLICATE_ACCOUNT");
  }

  if (
    keys.filter(k => k.isSigner).length !== 1
  ) {
    throw new Error("INVALID_SIGNER_COUNT");
  }

  return new TransactionInstruction({
    programId: programAddress(asset),
    keys,
    data,
  });
}

function solAccounts(c: SolContext) {

  const expected = deriveSolCanonicalContext(
    c.round,
    c.user,
    c.registryIndex
  );

  assertCanonicalAddress(
    c.record, expected.record, "SOL_RECORD"
  );

  assertCanonicalAddress(
    c.registry, expected.registry, "SOL_REGISTRY"
  );

  assertCanonicalAddress(
    c.index, expected.index, "SOL_INDEX"
  );

  assertCanonicalAddress(
    c.lock, expected.lock, "SOL_LOCK"
  );

  assertCanonicalAddress(
    c.pool, expected.pool, "SOL_POOL"
  );

  assertCanonicalAddress(
    c.position, expected.position, "SOL_POSITION"
  );

  const vault = deriveMonetaryVault(
    "SOL", c.round
  );

  return {
    vault,
    policy: deriveCanonicalPolicy(c.round),
    custody: deriveSolCustody(vault),
  };
}

function stableAccounts(
  asset: StableAsset,
  c: Context
) {

  if (asset !== "USDC" && asset !== "USDT") {
    throw new Error("INVALID_STABLE_ASSET");
  }

  const vault = deriveMonetaryVault(
    asset, c.round
  );

  const expected = deriveUserMonetaryAccounts(
    asset, c.round, c.user
  );

  assertCanonicalAddress(
    c.record, expected.record, asset + "_RECORD"
  );

  const mint = mintAddress(asset);

  if (!mint) {
    throw new Error("INVALID_MINT");
  }

  return {
    vault,
    policy: deriveCanonicalPolicy(c.round),
    mint,
    guard: asset === "USDT"
      ? deriveUsdtGuard(vault)
      : null,
  };
}

// Offline instruction construction only.
// Not connected to a signing or broadcast route.

export function buildSolRegistration(
  c: SolContext
): TransactionInstruction {

  const { vault, policy } = solAccounts(c);

  return instruction("SOL", [
    W(c.record),
    W(c.registry),
    W(c.index),
    R(vault),
    R(c.round),
    R(policy),
    S(c.user),
    R(SYS),
  ], instructionDiscriminator(
    "initialize_deposit_record"
  ));
}

export function buildSolPositionBalance(
  c: SolContext
): TransactionInstruction {

  const { vault } = solAccounts(c);

  return instruction("SOL", [
    W(c.lock),
    R(vault),
    S(c.user),
    R(SYS),
  ], instructionDiscriminator(
    "initialize_position_balance"
  ));
}

export function buildSolDeposit(
  c: SolContext,
  amount: bigint
): TransactionInstruction {

  const {
    vault,
    policy,
    custody,
  } = solAccounts(c);

  return instruction("SOL", [
    R(c.round),
    R(policy),
    W(vault),
    W(custody),
    R(c.registry),
    W(c.record),
    S(c.user),
    R(SYS),
  ], encodeAmountInstruction(
    "deposit_sol", amount
  ));
}

export function buildSolPrediction(
  c: SolContext,
  direction: 1 | 2,
  amount: bigint
): TransactionInstruction {

  if (direction !== 1 && direction !== 2) {
    throw new Error("INVALID_DIRECTION");
  }

  const { vault, policy } = solAccounts(c);

  return instruction("SOL", [
    R(c.round),
    R(policy),
    R(vault),
    R(c.record),
    W(c.lock),
    W(c.pool),
    W(c.position),
    S(c.user),
    R(SYS),
  ], Buffer.concat([
    instructionDiscriminator(
      "commit_sol_prediction"
    ),
    Buffer.from([direction]),
    encodeMonetaryU64(amount),
  ]));
}

export function buildStableRegistration(
  asset: StableAsset,
  c: Context
): TransactionInstruction {

  const {
    vault,
    policy,
    guard,
  } = stableAccounts(asset, c);

  const keys = [
    R(c.round),
    R(policy),
    R(vault),
  ];

  if (guard) keys.push(R(guard));

  keys.push(
    W(c.record),
    S(c.user),
    R(SYS)
  );

  return instruction(asset, keys,
    instructionDiscriminator(
      asset === "USDC"
        ? "register_usdc_depositor"
        : "register_usdt_depositor"
    )
  );
}

export function buildStableDeposit(
  asset: StableAsset,
  c: StableContext,
  amount: bigint
): TransactionInstruction {

  const {
    vault,
    policy,
    mint,
    guard,
  } = stableAccounts(asset, c);

  const keys = [
    R(c.round),
    R(policy),
    W(vault),
  ];

  if (guard) keys.push(R(guard));

  keys.push(
    W(c.record),
    W(c.source),
    W(c.custody),
    R(mint),
    S(c.user),
    R(TOKEN)
  );

  return instruction(asset, keys,
    encodeAmountInstruction(
      asset === "USDC"
        ? "deposit_usdc"
        : "deposit_usdt",
      amount
    )
  );
}


export function buildStablePrediction(
  asset: StableAsset,
  c: Context & { position: PublicKey },
  direction: 1 | 2,
  amount: bigint
): TransactionInstruction {

  if (direction !== 1 && direction !== 2) {
    throw new Error("INVALID_DIRECTION");
  }

  const {
    vault,
    policy,
    guard,
  } = stableAccounts(asset, c);

  const expected = deriveUserMonetaryAccounts(
    asset, c.round, c.user
  );

  assertCanonicalAddress(
    c.position,
    expected.position,
    asset + "_POSITION"
  );

  const keys = [
    R(c.round),
    R(policy),
    W(vault),
  ];

  if (guard) keys.push(R(guard));

  keys.push(
    W(c.record),
    W(c.position),
    S(c.user),
    R(SYS)
  );

  return instruction(
    asset,
    keys,
    Buffer.concat([
      instructionDiscriminator(
        asset === "USDC"
          ? "open_usdc_position"
          : "open_usdt_position"
      ),
      Buffer.from([direction]),
      encodeMonetaryU64(amount),
    ])
  );
}
