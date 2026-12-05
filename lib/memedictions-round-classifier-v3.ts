import type {
  decodeRoundAccount,
  decodeRoundPolicy,
  decodeRoundResult,
} from "./memedictions-round-reader-v3";

type Round =
  ReturnType<typeof decodeRoundAccount>;

type Policy =
  ReturnType<typeof decodeRoundPolicy>;

type Result =
  ReturnType<typeof decodeRoundResult>;

type ClassificationInput = {
  round: Round;
  policy: Policy;
  result: Result | null;
  chainNow: number;
};

function requireCondition(
  condition: boolean,
  code: string
): asserts condition {

  if (!condition) {
    throw new Error(code);
  }
}

export function classifyRoundState({
  round,
  policy,
  result,
  chainNow,
}: ClassificationInput) {

  requireCondition(
    Number.isSafeInteger(chainNow) &&
    chainNow > 0,
    "INVALID_CHAIN_TIME"
  );

  requireCondition(
    Number.isSafeInteger(policy.start) &&
    Number.isSafeInteger(policy.close) &&
    Number.isSafeInteger(policy.bettingClose),
    "INVALID_POLICY_NUMBERS"
  );

  const now = BigInt(chainNow);

  const start = BigInt(policy.start);

  const close = BigInt(policy.close);

  const deadline = BigInt(policy.bettingClose);

  const opening = BigInt(round.openingPriceRaw);

  const openingTime =
    BigInt(round.openingPriceTimestamp);

  requireCondition(
    round.market === "SOL/USD" ||
    round.market === "DOGE/USD",
    "INVALID_MARKET"
  );

  requireCondition(
    policy.round === round.address &&
    policy.market === round.market,
    "INVALID_POLICY_BINDING"
  );

  requireCondition(
    policy.version === 1 &&
    policy.duration === 300 &&
    start > BigInt(0) &&
    close - start === BigInt(300) &&
    deadline - start === BigInt(240) &&
    close - deadline === BigInt(60) &&
    BigInt(round.closingTime) === close,
    "INVALID_TEMPORAL_POLICY"
  );

  requireCondition(
    opening > BigInt(0) &&
    openingTime > BigInt(0) &&
    openingTime <= start &&
    start - openingTime <= BigInt(60),
    "INVALID_OPENING_PRICE"
  );

  requireCondition(
    [0, 1, 2].includes(round.statusRaw),
    "INVALID_ROUND_STATUS"
  );

  const safety = {
    purpose: "READ_ONLY" as const,
    activeRoundVerified: false,
    monetaryOperationsEnabled: false,
    predictionAuthorized: false,
    settlementAuthorized: false,
    signingAuthorized: false,
    broadcastAllowed: false,
    mainnetEnabled: false,
    eligibleForPrediction: false,
  };

  if (round.statusRaw === 1) {

    requireCondition(
      result !== null,
      "MISSING_RESOLVED_RESULT"
    );

    requireCondition(
      result.round === round.address &&
      result.authority === round.authority &&
      BigInt(result.openingPriceRaw) === opening,
      "INVALID_RESULT_BINDING"
    );

    const closing =
      BigInt(result.closingPriceRaw);

    const published =
      BigInt(result.closingPriceTimestamp);

    const closedAt =
      BigInt(result.closedAt);

    requireCondition(
      closing > BigInt(0),
      "INVALID_CLOSING_PRICE"
    );

    requireCondition(
      now >= close &&
      published >= close &&
      published - close <= BigInt(60) &&
      closedAt >= published &&
      closedAt <= now &&
      closedAt < close + BigInt(604800),
      "INVALID_RESULT_TIMING"
    );

    const expected =
      closing > opening
        ? 0
        : closing < opening
          ? 1
          : 2;

    requireCondition(
      result.outcomeRaw === expected,
      "OUTCOME_PRICE_MISMATCH"
    );

    const outcome =
      expected === 0
        ? "UP"
        : expected === 1
          ? "DOWN"
          : "TIE";

    return {
      ...safety,
      state: "ROUND_RESOLVED" as const,
      phase: "RESOLVED" as const,
      resultConsistent: true,
      outcome,
      openingPriceRaw: opening.toString(),
      closingPriceRaw: closing.toString(),
      closingPriceTimestamp:
        published.toString(),
      closedAt: closedAt.toString(),
      priceExponent: -8,
    };
  }

  requireCondition(
    result === null,
    "UNEXPECTED_RESULT_ACCOUNT"
  );

  if (round.statusRaw === 2) {

    return {
      ...safety,
      state: "ROUND_CANCELLED" as const,
      phase: "CANCELLED" as const,
      resultConsistent: false,
      outcome: null,
    };
  }

  const phase =
    now < start
      ? "SCHEDULED"
      : now < deadline
        ? "PREDICTION_WINDOW"
        : now < close
          ? "LOCKED"
          : now < close + BigInt(604800)
            ? "AWAITING_RESOLUTION"
            : "RECOVERY_REQUIRED";

  return {
    ...safety,

    // Preserve compatibility with existing
    // consumers of the explicit round API.

    state: "ROUND_CANDIDATE_UNVERIFIED" as const,

    phase,
    resultConsistent: false,
    outcome: null,
  };
}
