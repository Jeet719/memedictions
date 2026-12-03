import { PublicKey } from "@solana/web3.js";

import {
  decodeRoundAccount,
  decodeRoundPolicy,
  decodeRoundResult,
} from "./memedictions-round-reader-v3";

import {
  programAddress,
} from "./memedictions-devnet-v3";

type Account = {
  owner: PublicKey;
  executable: boolean;
  data: Buffer;
};

type LocatedAccount = {
  address: PublicKey;
  account: Account;
};

const AUTHORITY =
  "HAv78VyWR7syQ6n9t9EGYnTdSY4LeDgnKZBktT6Exsgj";

const SAFETY = {
  deployedSchemaVerified: false,
  liveAccountsVerified: false,
  outcomeVerified: false,
  payoutVerified: false,
  claimAuthorized: false,
  monetaryOperationsEnabled: false,
  settlementAuthorized: false,
  predictionAuthorized: false,
  signingAuthorized: false,
  broadcastAllowed: false,
  mainnetEnabled: false,
} as const;

export function deriveHistoryResultAddress(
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

export function inspectHistoryOutcome(
  roundAccount: LocatedAccount,
  policyAccount: LocatedAccount,
  resultAccount: LocatedAccount | null,
  observedChainTime: number
) {

  if (
    !Number.isSafeInteger(observedChainTime) ||
    observedChainTime <= 0
  ) {
    throw new Error("INVALID_HISTORY_CLOCK");
  }

  const round = decodeRoundAccount(
    roundAccount.address,
    roundAccount.account
  );

  if (round.authority !== AUTHORITY) {
    throw new Error("INVALID_HISTORY_AUTHORITY");
  }

  const policy = decodeRoundPolicy(
    policyAccount.address,
    policyAccount.account,
    round
  );

  const resultAddress =
    deriveHistoryResultAddress(
      roundAccount.address
    );

  const base = {
    network: "devnet" as const,
    purpose: "READ_ONLY" as const,
    market: round.market,
    roundId: round.roundId,
    roundAddress: round.address,
    resultAddress: resultAddress.toBase58(),
    startTime: policy.start,
    closingTime: policy.close,
    bettingDeadline: policy.bettingClose,
    openingPriceRaw: round.openingPriceRaw,
    observedChainTime,
  };

  if (resultAccount === null) {

    return {
      ...base,

      state:
        "RESULT_NOT_OBSERVED" as const,

      resultPresent: false as const,
      structuralResultBindingMatched: false as const,

      outcomeCandidate: null,
      closingPriceRaw: null,
      closingPriceTimestamp: null,
      closedAt: null,

      ...SAFETY,
    };

  }

  if (
    !resultAccount.address.equals(
      resultAddress
    )
  ) {
    throw new Error("INVALID_RESULT_ADDRESS");
  }

  const result = decodeRoundResult(
    resultAccount.address,
    resultAccount.account,
    roundAccount.address
  );

  if (
    result.authority !== round.authority
  ) {
    throw new Error("RESULT_AUTHORITY_MISMATCH");
  }

  if (
    result.openingPriceRaw !==
    round.openingPriceRaw
  ) {
    throw new Error("RESULT_OPENING_PRICE_MISMATCH");
  }

  const closedAt =
    BigInt(result.closedAt);

  const closingPriceTime =
    BigInt(result.closingPriceTimestamp);

  const openingPriceTime =
    BigInt(round.openingPriceTimestamp);

  const close =
    BigInt(policy.close);

  const clock =
    BigInt(observedChainTime);

  if (
    closedAt < close ||
    closedAt > clock ||
    closingPriceTime > closedAt ||
    closingPriceTime < openingPriceTime
  ) {
    throw new Error("INVALID_RESULT_TEMPORAL_BINDING");
  }

  const opening =
    BigInt(result.openingPriceRaw);

  const closing =
    BigInt(result.closingPriceRaw);

  const expectedOutcome =
    closing > opening
      ? 0
      : closing < opening
        ? 1
        : 2;

  if (
    result.outcomeRaw !== expectedOutcome
  ) {
    throw new Error("RESULT_DIRECTION_MISMATCH");
  }

  const outcomeCandidate =
    expectedOutcome === 0
      ? "UP" as const
      : expectedOutcome === 1
        ? "DOWN" as const
        : "TIE" as const;

  return {
    ...base,

    state:
      "RESULT_CANDIDATE_UNVERIFIED" as const,

    resultPresent: true as const,

    structuralResultBindingMatched:
      true as const,

    outcomeCandidate,

    closingPriceRaw:
      result.closingPriceRaw,

    closingPriceTimestamp:
      result.closingPriceTimestamp,

    closedAt:
      result.closedAt,

    ...SAFETY,
  };

}
