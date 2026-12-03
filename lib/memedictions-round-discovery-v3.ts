import { PublicKey } from "@solana/web3.js";

type Market = "DOGE/USD" | "SOL/USD";

type Candidate = {
  address: string;
  authority: string;
  roundId: string;
  market: Market;
  startTime: number;
  bettingDeadline: number;
  closingTime: number;
  durationSeconds: number;
  policyAddress: string;
  resultPresent: boolean;
};

const PROGRAM = new PublicKey(
  "DE7zZXCuy1ZepDEwgnDDV3V7nSp3ye9P79C3YH2QaPu6"
);

const AUTHORITY = new PublicKey(
  "HAv78VyWR7syQ6n9t9EGYnTdSY4LeDgnKZBktT6Exsgj"
);

const MAX_U64 =
  BigInt("18446744073709551615");

const MAX_CANDIDATES = 128;

const safety = Object.freeze({
  network: "devnet" as const,
  mode: "READ_ONLY" as const,
  deployedSchemaVerified: false as const,
  activeRoundVerified: false as const,
  monetaryOperationsEnabled: false as const,
  signingAuthorized: false as const,
  broadcastAllowed: false as const,
});

function unavailable(code: string) {

  return {
    ...safety,
    ok: false as const,
    code,
    candidate: null,
    phase: "UNAVAILABLE" as const,
  };
}

function canonical(
  value: unknown
): PublicKey {

  if (typeof value !== "string") {

    throw new Error("INVALID_ADDRESS");

  }

  const key = new PublicKey(value);

  if (key.toBase58() !== value) {

    throw new Error("NON_CANONICAL_ADDRESS");

  }

  return key;
}

function validTime(
  value: unknown
): value is number {

  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

function inspectCandidate(
  candidate: Candidate
): void {

  if (!candidate || typeof candidate !== "object") {

    throw new Error("INVALID_CANDIDATE");

  }

  if (
    candidate.market !== "DOGE/USD" &&
    candidate.market !== "SOL/USD"
  ) {

    throw new Error("INVALID_MARKET");

  }

  const authority =
    canonical(candidate.authority);

  if (!authority.equals(AUTHORITY)) {

    throw new Error("UNTRUSTED_AUTHORITY");

  }

  if (
    typeof candidate.roundId !== "string" ||
    !/^(0|[1-9][0-9]{0,19})(?![\s\S])/.test(
      candidate.roundId
    )
  ) {

    throw new Error("INVALID_ROUND_ID");

  }

  const id = BigInt(candidate.roundId);

  if (id > MAX_U64) {

    throw new Error("ROUND_ID_OVERFLOW");

  }

  const encoded = Buffer.alloc(8);

  encoded.writeBigUInt64LE(id);

  const [round] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("pyth_round_v1"),
        authority.toBuffer(),
        encoded,
      ],
      PROGRAM
    );

  if (
    !canonical(candidate.address).equals(round)
  ) {

    throw new Error("NON_CANONICAL_ROUND");

  }

  const [policy] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("round_policy_v1"),
        round.toBuffer(),
      ],
      PROGRAM
    );

  if (
    !canonical(candidate.policyAddress)
      .equals(policy)
  ) {

    throw new Error("NON_CANONICAL_POLICY");

  }

  if (
    !validTime(candidate.startTime) ||
    !validTime(candidate.bettingDeadline) ||
    !validTime(candidate.closingTime)
  ) {

    throw new Error("INVALID_TIMESTAMPS");

  }

  if (
    candidate.durationSeconds !== 300 ||
    candidate.closingTime -
      candidate.startTime !== 300 ||
    candidate.bettingDeadline -
      candidate.startTime !== 240 ||
    candidate.closingTime -
      candidate.bettingDeadline !== 60
  ) {

    throw new Error("INVALID_TEMPORAL_POLICY");

  }

  if (
    typeof candidate.resultPresent !== "boolean"
  ) {

    throw new Error("INVALID_RESULT_STATE");

  }
}

export function selectRoundCandidate(
  market: Market,
  candidates: readonly Candidate[],
  chainNow: number
) {

  if (
    market !== "DOGE/USD" &&
    market !== "SOL/USD"
  ) {

    return unavailable("INVALID_MARKET");

  }

  if (!validTime(chainNow)) {

    return unavailable("INVALID_CHAIN_CLOCK");

  }

  if (!Array.isArray(candidates)) {

    return unavailable("INVALID_INVENTORY");

  }

  if (candidates.length > MAX_CANDIDATES) {

    return unavailable("DISCOVERY_LIMIT_EXCEEDED");

  }

  if (candidates.length === 0) {

    return unavailable("NO_ROUNDS_DISCOVERED");

  }

  const seen = new Set<string>();

  const matching: Candidate[] = [];

  try {

    for (const candidate of candidates) {

      inspectCandidate(candidate);

      if (seen.has(candidate.address)) {

        return unavailable(
          "DUPLICATE_ROUND_CANDIDATE"
        );

      }

      seen.add(candidate.address);

      if (candidate.market !== market) {

        continue;

      }

      // A result must not be present before closing.

      if (
        candidate.resultPresent &&
        chainNow < candidate.closingTime
      ) {

        return unavailable(
          "PREMATURE_RESULT_CANDIDATE"
        );

      }

      matching.push(candidate);
    }

  } catch {

    return unavailable("INVALID_ROUND_CANDIDATE");

  }

  if (matching.length === 0) {

    return unavailable("NO_MARKET_ROUNDS");

  }

  const current = matching.filter(candidate =>
    chainNow >= candidate.startTime &&
    chainNow < candidate.closingTime &&
    !candidate.resultPresent
  );

  if (current.length > 1) {

    return unavailable("AMBIGUOUS_CURRENT_ROUNDS");

  }

  if (current.length === 0) {

    return unavailable("NO_CURRENT_ROUND");

  }

  const candidate = current[0];

  const phase =
    chainNow < candidate.bettingDeadline
      ? "OPEN_CANDIDATE" as const
      : "LOCKED_CANDIDATE" as const;

  return {
    ...safety,
    ok: true as const,
    code: "ROUND_CANDIDATE_UNVERIFIED",
    phase,

    candidate: {
      ...candidate,
      remainingSeconds:
        candidate.closingTime - chainNow,
      bettingRemainingSeconds:
        Math.max(
          0,
          candidate.bettingDeadline - chainNow
        ),
    },
  };
}
