export const HISTORY_MAX_AGE_MS = 90000;

export type HistoryView = {
  wallet: string;
  state:
    | "NO_MATCHING_POSITIONS_OBSERVED"
    | "HISTORY_REQUIRES_VERIFICATION";
  discovered: number;
  unresolved: number;
  verifiedPositions: 0;
  contextSlot: number;
  observedAt: string;
  observedAtMs: number;
  recordsWithheld: boolean;
};

const SAFETY_FLAGS = [
  "deployedSchemaVerified",
  "historyComplete",
  "outcomeVerified",
  "payoutVerified",
  "claimAuthorized",
  "predictionAuthorized",
  "monetaryOperationsEnabled",
  "settlementAuthorized",
  "signingAuthorized",
  "broadcastAllowed",
  "mainnetEnabled",
] as const;

function invalid(): never {
  throw new Error("INVALID_HISTORY_VIEW");
}

export function parseHistoryView(
  value: unknown,
  expectedWallet: string,
  now: number
): HistoryView {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !expectedWallet ||
    !Number.isSafeInteger(now) ||
    now <= 0
  ) {
    return invalid();
  }

  const v = value as Record<string, unknown>;

  if (
    v.ok !== true ||
    v.network !== "devnet" ||
    v.mode !== "READ_ONLY" ||
    v.wallet !== expectedWallet ||
    v.inventoryQueryCompleted !== true
  ) {
    return invalid();
  }

  for (const flag of SAFETY_FLAGS) {

    if (v[flag] !== false) {
      return invalid();
    }

  }

  if (
    typeof v.discovered !== "number" ||
    !Number.isSafeInteger(v.discovered) ||
    v.discovered < 0 ||
    v.discovered > 96 ||
    typeof v.unresolved !== "number" ||
    !Number.isSafeInteger(v.unresolved) ||
    v.unresolved < 0 ||
    v.unresolved > v.discovered ||
    v.verifiedPositions !== 0 ||
    !Array.isArray(v.records) ||
    v.records.length !== 0 ||
    typeof v.contextSlot !== "number" ||
    !Number.isSafeInteger(v.contextSlot) ||
    v.contextSlot <= 0
  ) {
    return invalid();
  }

  const state =
    v.discovered === 0
      ? "NO_MATCHING_POSITIONS_OBSERVED"
      : "HISTORY_REQUIRES_VERIFICATION";

  if (
    v.state !== state ||
    v.recordsWithheld !== (v.discovered > 0)
  ) {
    return invalid();
  }

  if (typeof v.observedAt !== "string") {
    return invalid();
  }

  const observedAtMs =
    Date.parse(v.observedAt);

  if (
    !Number.isSafeInteger(observedAtMs) ||
    new Date(observedAtMs).toISOString() !==
      v.observedAt ||
    observedAtMs > now + 5000 ||
    now - observedAtMs > HISTORY_MAX_AGE_MS
  ) {
    return invalid();
  }

  return {
    wallet: expectedWallet,
    state,
    discovered: v.discovered,
    unresolved: v.unresolved,
    verifiedPositions: 0,
    contextSlot: v.contextSlot,
    observedAt: v.observedAt,
    observedAtMs,
    recordsWithheld: v.discovered > 0,
  };

}

export function currentHistoryView(
  view: HistoryView | null,
  wallet: string,
  now: number
): HistoryView | null {

  if (
    !view ||
    !wallet ||
    view.wallet !== wallet ||
    !Number.isSafeInteger(now) ||
    view.observedAtMs > now + 5000 ||
    now - view.observedAtMs >
      HISTORY_MAX_AGE_MS
  ) {
    return null;
  }

  return view;

}
