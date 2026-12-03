import {
  readWalletHistory,
  validateHistoryWallet,
} from "./memedictions-history-reader-v3";

type HistoryResult =
  Awaited<ReturnType<typeof readWalletHistory>>;

type HistoryLoader =
  (wallet: string) => Promise<HistoryResult>;

const CACHE_TTL_MS = 10000;
const MAX_CACHE_ENTRIES = 16;
const MAX_CONCURRENT_QUERIES = 2;

const SAFETY = {
  deployedSchemaVerified: false,
  historyComplete: false,
  outcomeVerified: false,
  payoutVerified: false,
  claimAuthorized: false,
  predictionAuthorized: false,
  monetaryOperationsEnabled: false,
  settlementAuthorized: false,
  signingAuthorized: false,
  broadcastAllowed: false,
  mainnetEnabled: false,
} as const;

function response(
  body: unknown,
  status: number,
  retryAfter?: string
) {

  return new Response(
    JSON.stringify(body),
    {
      status,
      headers: {
        "Content-Type":
          "application/json; charset=utf-8",

        "Cache-Control":
          "no-store, max-age=0",

        "X-Content-Type-Options":
          "nosniff",

        ...(retryAfter
          ? {"Retry-After":retryAfter}
          : {}),
      },
    }
  );

}

function failure(
  code: string,
  status: number,
  retryAfter?: string
) {

  return response(
    {
      ok: false,
      network: "devnet",
      mode: "READ_ONLY",
      error: code,
      ...SAFETY,
    },
    status,
    retryAfter
  );

}

export function parseHistoryRequest(
  request: Request
): string {

  const url = new URL(request.url);

  const keys =
    Array.from(url.searchParams.keys());

  if (
    keys.length !== 1 ||
    keys[0] !== "wallet"
  ) {
    throw new Error(
      "INVALID_HISTORY_QUERY"
    );
  }

  return validateHistoryWallet(
    url.searchParams.get("wallet")
  ).toBase58();

}

export function projectHistoryResult(
  result: HistoryResult,
  wallet: string
) {

  if (
    result.ok !== true ||
    result.network !== "devnet" ||
    result.wallet !== wallet ||
    result.mode !== "READ_ONLY" ||
    result.inventoryQueryCompleted !== true ||
    !Number.isSafeInteger(result.contextSlot) ||
    result.contextSlot <= 0 ||
    !Number.isSafeInteger(result.discovered) ||
    !Number.isSafeInteger(result.unresolved) ||
    !Number.isSafeInteger(result.resultCandidates) ||
    !Number.isSafeInteger(result.resultsNotObserved) ||
    result.discovered < 0 ||
    result.unresolved < 0 ||
    result.resultCandidates < 0 ||
    result.resultsNotObserved < 0 ||
    result.discovered > 96 ||
    !Array.isArray(result.candidates) ||
    result.discovered !==
      result.candidates.length + result.unresolved ||
    result.candidates.length !==
      result.resultCandidates + result.resultsNotObserved
  ) {
    throw new Error(
      "INVALID_HISTORY_RESPONSE"
    );
  }

  const expectedState =
    result.unresolved > 0
      ? "PARTIAL_UNVERIFIED"
      : result.discovered === 0
        ? "NO_MATCHING_POSITIONS_OBSERVED"
        : "CANDIDATES_UNVERIFIED";

  if (result.state !== expectedState) {
    throw new Error(
      "INCONSISTENT_HISTORY_STATE"
    );
  }

  for (const flag of [
    result.deployedSchemaVerified,
    result.historyComplete,
    result.outcomeVerified,
    result.payoutVerified,
    result.monetaryOperationsEnabled,
    result.predictionAuthorized,
    result.settlementAuthorized,
    result.signingAuthorized,
    result.broadcastAllowed,
    result.mainnetEnabled,
  ]) {

    if (flag !== false) {
      throw new Error(
        "UNSAFE_HISTORY_RESPONSE"
      );
    }

  }

  // Do not expose unverified monetary records.
  // Populated account schemas must be certified
  // before individual prediction details are public.

  const state =
    result.discovered === 0
      ? "NO_MATCHING_POSITIONS_OBSERVED"
      : "HISTORY_REQUIRES_VERIFICATION";

  return {
    ok: true as const,
    network: "devnet" as const,
    mode: "READ_ONLY" as const,
    wallet,
    state,
    contextSlot: result.contextSlot,
    observedAt: result.observedAt,

    discovered: result.discovered,
    unresolved: result.unresolved,

    verifiedPositions: 0,
    records: [],

    recordsWithheld:
      result.discovered > 0,

    inventoryQueryCompleted: true,

    ...SAFETY,
  };

}

type PublicHistory =
  ReturnType<typeof projectHistoryResult>;

export function createHistoryHandler(
  loader: HistoryLoader = readWalletHistory,
  now: () => number = Date.now
) {

  const cache = new Map<
    string,
    {
      expires: number;
      value: PublicHistory;
    }
  >();

  const inflight = new Map<
    string,
    Promise<PublicHistory>
  >();

  return async function handleHistory(
    request: Request
  ): Promise<Response> {

    if (request.method !== "GET") {
      return failure(
        "METHOD_NOT_ALLOWED",
        405
      );
    }

    let wallet: string;

    try {

      wallet =
        parseHistoryRequest(request);

    } catch {

      return failure(
        "INVALID_HISTORY_QUERY",
        400
      );

    }

    const time = now();

    for (const [key,entry] of cache) {

      if (entry.expires <= time) {
        cache.delete(key);
      }

    }

    const cached = cache.get(wallet);

    if (cached) {
      return response(cached.value,200);
    }

    let pending = inflight.get(wallet);

    if (!pending) {

      if (
        inflight.size >=
        MAX_CONCURRENT_QUERIES
      ) {

        return failure(
          "HISTORY_BUSY",
          503,
          "5"
        );

      }

      pending = Promise.resolve()
        .then(() => loader(wallet))
        .then(result => {

          const value =
            projectHistoryResult(
              result,wallet
            );

          // Do not cache unresolved inventories.
          if (value.unresolved === 0) {

            if (
              cache.size >=
              MAX_CACHE_ENTRIES
            ) {

              const oldest =
                cache.keys().next().value;

              if (oldest !== undefined) {
                cache.delete(oldest);
              }

            }

            cache.set(wallet,{
              expires: now()+CACHE_TTL_MS,
              value,
            });

          }

          return value;

        })
        .finally(() => {
          inflight.delete(wallet);
        });

      inflight.set(wallet,pending);

    }

    try {

      return response(
        await pending,
        200
      );

    } catch {

      return failure(
        "HISTORY_UNAVAILABLE",
        503,
        "10"
      );

    }

  };

}
