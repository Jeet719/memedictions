import { createHash } from "node:crypto";

import {
  PublicKey,
} from "@solana/web3.js";

import {
  programAddress,
  mintAddress,
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

import {
  deriveUserMonetaryAccounts,
} from "./memedictions-canonical-v3";

import {
  decodePositionCandidate,
  bindPositionCandidateToRound,
} from "./memedictions-history-decoder-v3";

import {
  decodeRoundAccount,
  decodeRoundPolicy,
} from "./memedictions-round-reader-v3";

type Account = {
  owner: PublicKey;
  executable: boolean;
  data: Buffer;
};

type LocatedAccount = {
  address: PublicKey;
  account: Account;
};

const AUTHORITY = new PublicKey(
  "HAv78VyWR7syQ6n9t9EGYnTdSY4LeDgnKZBktT6Exsgj"
);

const VAULT_LAYOUTS = {
  SOL: {
    name: "RoundVault",
    seed: "round_vault_v3",
    length: 99,
  },
  USDC: {
    name: "UsdcRoundVault",
    seed: "usdc_vault_v3",
    length: 146,
  },
  USDT: {
    name: "UsdtRoundVault",
    seed: "usdt_vault_v5",
    length: 146,
  },
} as const;

function layoutFor(asset: MonetaryAsset) {

  if (
    asset !== "SOL" &&
    asset !== "USDC" &&
    asset !== "USDT"
  ) {
    throw new Error("INVALID_HISTORY_ASSET");
  }

  return VAULT_LAYOUTS[asset];

}

export function vaultDiscriminator(
  asset: MonetaryAsset
): Buffer {

  return createHash("sha256")
    .update("account:" + layoutFor(asset).name)
    .digest()
    .subarray(0,8);

}

export function decodeHistoryVaultCandidate(
  asset: MonetaryAsset,
  address: PublicKey,
  account: Account
) {

  const layout = layoutFor(asset);

  const program = programAddress(asset);

  if (
    !account.owner.equals(program) ||
    account.executable
  ) {
    throw new Error("INVALID_HISTORY_VAULT_OWNER");
  }

  const d = account.data;

  if (
    !Buffer.isBuffer(d) ||
    d.length !== layout.length
  ) {
    throw new Error("INVALID_HISTORY_VAULT_LENGTH");
  }

  if (
    !d.subarray(0,8)
      .equals(vaultDiscriminator(asset))
  ) {
    throw new Error(
      "INVALID_HISTORY_VAULT_DISCRIMINATOR"
    );
  }

  const round = new PublicKey(
    d.subarray(8,40)
  );

  if (
    PublicKey.isOnCurve(round.toBytes())
  ) {
    throw new Error("INVALID_VAULT_ROUND");
  }

  const [expected,bump] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from(layout.seed),
        round.toBuffer(),
      ],
      program
    );

  if (
    !address.equals(expected) ||
    d[d.length-1] !== bump
  ) {
    throw new Error("NON_CANONICAL_HISTORY_VAULT");
  }

  const mint = new PublicKey(
    asset === "SOL"
      ? d.subarray(41,73)
      : d.subarray(40,72)
  );

  const custody = asset === "SOL"
    ? null
    : new PublicKey(
        d.subarray(72,104)
      ).toBase58();

  if (asset !== "SOL") {

    const expectedMint = mintAddress(asset);

    if (
      !expectedMint ||
      !mint.equals(expectedMint)
    ) {
      throw new Error("HISTORY_VAULT_MINT_MISMATCH");
    }

  }

  return {
    asset,
    address: address.toBase58(),
    round: round.toBase58(),
    mintRaw: mint.toBase58(),
    custody,
    assetKindRaw: asset === "SOL"
      ? d[40]
      : null,
    statusRaw: d[d.length-2],
    bump,
    purpose: "READ_ONLY" as const,
    deployedSchemaVerified: false as const,
    monetaryOperationsEnabled: false as const,
  };

}

export function bindHistoryCandidate(
  asset: MonetaryAsset,
  wallet: PublicKey,
  positionAccount: LocatedAccount,
  vaultAccount: LocatedAccount,
  roundAccount: LocatedAccount,
  policyAccount: LocatedAccount
) {

  const position = decodePositionCandidate(
    asset,
    positionAccount.address,
    positionAccount.account,
    wallet
  );

  const vault = decodeHistoryVaultCandidate(
    asset,
    vaultAccount.address,
    vaultAccount.account
  );

  if (
    position.vault !== vault.address
  ) {
    throw new Error("HISTORY_POSITION_VAULT_MISMATCH");
  }

  if (
    vault.round !==
      roundAccount.address.toBase58()
  ) {
    throw new Error("HISTORY_VAULT_ROUND_MISMATCH");
  }

  const round = decodeRoundAccount(
    roundAccount.address,
    roundAccount.account
  );

  if (
    round.authority !== AUTHORITY.toBase58()
  ) {
    throw new Error("UNEXPECTED_HISTORY_AUTHORITY");
  }

  const policy = decodeRoundPolicy(
    policyAccount.address,
    policyAccount.account,
    round
  );

  const canonical =
    deriveUserMonetaryAccounts(
      asset,
      roundAccount.address,
      wallet
    );

  if (
    !canonical.vault.equals(
      vaultAccount.address
    ) ||
    !canonical.position.equals(
      positionAccount.address
    )
  ) {
    throw new Error("HISTORY_CANONICAL_MISMATCH");
  }

  const bound = bindPositionCandidateToRound(
    asset,
    positionAccount.address,
    positionAccount.account,
    wallet,
    roundAccount.address
  );

  return {
    ...bound,
    network: "devnet" as const,
    market: round.market,
    roundId: round.roundId,
    roundAddress: round.address,
    startTime: policy.start,
    closingTime: policy.close,
    bettingDeadline: policy.bettingClose,
    roundDurationSeconds: policy.duration,
    vaultStatusRaw: vault.statusRaw,
    roundStatusRaw: round.statusRaw,

    structuralAccountBindingMatched: true as const,

    // Structural consistency is not proof
    // of a populated deployed schema.

    deployedSchemaVerified: false as const,
    liveAccountsVerified: false as const,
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
