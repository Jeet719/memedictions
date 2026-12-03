import {
  evaluateRoundTiming,
  type RoundMarket,
} from "./round-timing";

type RecordValue = Record<string, unknown>;

function isRecord(
  value: unknown
): value is RecordValue {

  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export function validateRoundSnapshot(
  payload: unknown,
  market: RoundMarket,
  roundId: string | null,
  now: number
) {

  if (
    !isRecord(payload) ||
    payload.ok !== true ||
    payload.network !== "devnet" ||
    payload.mode !== "READ_ONLY" ||
    payload.market !== market ||
    payload.roundId !== roundId ||
    payload.mainnetEnabled !== false ||
    payload.monetaryOperationsEnabled !== false ||
    payload.predictionAuthorized !== false ||
    payload.settlementAuthorized !== false ||
    payload.activeRoundVerified !== false ||
    payload.deployedSchemaVerified !== false
  ) {

    throw new Error("INVALID_ROUND_RESPONSE");
  }

  const clock = payload.clock;

  if (!isRecord(clock)) {
    throw new Error("MISSING_CHAIN_CLOCK");
  }

  const chainTime = clock.unixTimestamp;
  const contextSlot = clock.contextSlot;

  if (
    typeof chainTime !== "number" ||
    !Number.isSafeInteger(chainTime) ||
    chainTime <= 0 ||
    typeof contextSlot !== "number" ||
    !Number.isSafeInteger(contextSlot) ||
    contextSlot <= 0 ||
    typeof clock.slot !== "string" ||
    !/^[1-9][0-9]{0,19}(?![\s\S])/.test(clock.slot)
  ) {
    throw new Error("INVALID_CHAIN_CLOCK");
  }

  if (
    BigInt(clock.slot) >
    BigInt(contextSlot)
  ) {
    throw new Error("INVALID_CHAIN_SLOT");
  }

  if (
    !Number.isSafeInteger(now) ||
    now - chainTime > 90 ||
    chainTime - now > 5
  ) {
    throw new Error("STALE_CHAIN_CLOCK");
  }

  if (payload.state === "ROUND_NOT_FOUND") {

    if (
      payload.round !== null ||
      payload.policy !== null ||
      payload.result !== null
    ) {
      throw new Error("INVALID_MISSING_ROUND");
    }

    return {
      state: "ROUND_NOT_FOUND" as const,
      chainTime,
      contextSlot,
      timing: evaluateRoundTiming(
        market, null, chainTime
      ),
      monetaryOperationsEnabled: false,
    };
  }

  if (
    payload.state !==
      "ROUND_CANDIDATE_UNVERIFIED" ||
    !isRecord(payload.round) ||
    !isRecord(payload.policy)
  ) {

    throw new Error("INVALID_ROUND_STATE");
  }

  const round = payload.round;
  const policy = payload.policy;

  if (
    round.market !== market ||
    round.roundId !== roundId ||
    policy.market !== market ||
    typeof round.address !== "string" ||
    policy.round !== round.address ||
    policy.version !== 1 ||
    policy.duration !== 300 ||
    policy.predictionWindowSeconds !== 240 ||
    policy.lockWindowSeconds !== 60 ||
    policy.monetaryOperationsEnabled !== false ||
    round.monetaryOperationsEnabled !== false ||
    typeof policy.start !== "number" ||
    typeof policy.close !== "number" ||
    typeof policy.bettingClose !== "number" ||
    round.closingTime !== String(policy.close)
  ) {

    throw new Error("INVALID_ROUND_POLICY");
  }

  const candidateTiming = evaluateRoundTiming(
    market,
    {
      market,
      start: policy.start,
      close: policy.close,
      bettingClose: policy.bettingClose,
    },
    chainTime
  );

  if (
    candidateTiming.phase === "UNAVAILABLE"
  ) {

    throw new Error("INVALID_ROUND_TIMING");
  }

  // Never expose an unverified candidate
  // as an active or actionable round.

  return {
    state: "ROUND_CANDIDATE_UNVERIFIED" as const,
    chainTime,
    contextSlot,
    timing: evaluateRoundTiming(
      market, null, chainTime
    ),
    monetaryOperationsEnabled: false,
  };
}


export function validateAutomaticRoundSnapshot(
  payload: unknown,
  market: RoundMarket,
  now: number
) {

  if (
    !isRecord(payload) ||
    payload.discoveryMode !== "AUTOMATIC" ||
    payload.signingAuthorized !== false ||
    payload.broadcastAllowed !== false ||
    !isRecord(payload.clock)
  ) {

    throw new Error("INVALID_AUTOMATIC_RESPONSE");

  }

  const count = payload.discoveredCount;
  const slot = payload.inventorySlot;
  const context = payload.clock.contextSlot;

  if (
    typeof count !== "number" ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > 32 ||
    typeof slot !== "number" ||
    !Number.isSafeInteger(slot) ||
    slot <= 0 ||
    typeof context !== "number" ||
    !Number.isSafeInteger(context) ||
    slot > context
  ) {

    throw new Error("INVALID_DISCOVERY_CONTEXT");

  }

  if (payload.state === "ROUND_NOT_FOUND") {

    const validCode =
      payload.code === "NO_ROUNDS_DISCOVERED"
        ? count === 0
        : (
            payload.code === "NO_MARKET_ROUNDS" ||
            payload.code === "NO_CURRENT_ROUND"
          ) && count > 0;

    if (
      !validCode ||
      payload.roundId !== null ||
      payload.candidate !== null ||
      payload.phase !== "UNAVAILABLE"
    ) {

      throw new Error("INVALID_EMPTY_DISCOVERY");

    }

    return validateRoundSnapshot(
      payload,
      market,
      null,
      now
    );

  }

  if (
    payload.state !== "ROUND_CANDIDATE_UNVERIFIED" ||
    payload.code !== "ROUND_CANDIDATE_UNVERIFIED" ||
    count === 0 ||
    typeof payload.roundId !== "string" ||
    !isRecord(payload.candidate) ||
    !isRecord(payload.round) ||
    !isRecord(payload.policy) ||
    payload.result !== null
  ) {

    throw new Error("INVALID_DISCOVERED_CANDIDATE");

  }

  const id = payload.roundId;

  if (
    !/^(0|[1-9][0-9]{0,19})$/.test(id) ||
    id.trim() !== id ||
    BigInt(id) > BigInt("18446744073709551615")
  ) {

    throw new Error("INVALID_DISCOVERED_ROUND_ID");

  }

  const candidate = payload.candidate;
  const round = payload.round;
  const policy = payload.policy;
  const chainTime = payload.clock.unixTimestamp;

  if (
    candidate.roundId !== id ||
    candidate.market !== market ||
    candidate.address !== round.address ||
    candidate.authority !== round.authority ||
    candidate.authority !==
      "HAv78VyWR7syQ6n9t9EGYnTdSY4LeDgnKZBktT6Exsgj" ||
    candidate.policyAddress !== policy.address ||
    candidate.startTime !== policy.start ||
    candidate.closingTime !== policy.close ||
    candidate.bettingDeadline !== policy.bettingClose ||
    candidate.durationSeconds !== 300 ||
    candidate.resultPresent !== false ||
    typeof chainTime !== "number" ||
    typeof policy.start !== "number" ||
    typeof policy.close !== "number" ||
    typeof policy.bettingClose !== "number" ||
    chainTime < policy.start ||
    chainTime >= policy.close ||
    candidate.remainingSeconds !==
      policy.close - chainTime ||
    candidate.bettingRemainingSeconds !==
      Math.max(0, policy.bettingClose - chainTime)
  ) {

    throw new Error("INVALID_CANDIDATE_BINDING");

  }

  const expectedPhase =
    chainTime < policy.bettingClose
      ? "OPEN_CANDIDATE"
      : "LOCKED_CANDIDATE";

  if (payload.phase !== expectedPhase) {

    throw new Error("INVALID_CANDIDATE_PHASE");

  }

  // Reuse the existing snapshot validator.
  // Never expose a candidate as actionable.

  return validateRoundSnapshot(
    payload,
    market,
    id,
    now
  );

}
