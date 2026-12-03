import {
  PublicKey,
} from "@solana/web3.js";

import {
  MEMEDICTIONS_DEVNET as config,
  programAddress,
} from "./memedictions-devnet-v3";

import {
  validatePredictionIntent,
} from "./memedictions-intent-v3";

import {
  buildOfflinePredictionTransaction,
  verifyOfflineTransaction,
} from "./memedictions-transaction-v3";

type RecordValue = Record<string,unknown>;

function asRecord(
  value: unknown
): RecordValue {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("INVALID_FIXTURE_CONTEXT");
  }

  return value as RecordValue;

}

function exactFields(
  value: RecordValue,
  expected: string[]
): void {

  const actual = Object.keys(value);

  if (
    actual.length !== expected.length ||
    actual.some(k => !expected.includes(k))
  ) {
    throw new Error("INVALID_FIXTURE_FIELDS");
  }

}

function fixtureKey(
  namespace: string,
  seeds: Buffer[]
): PublicKey {

  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("offline_fixture_v1"),
      Buffer.from(namespace),
      ...seeds,
    ],
    programAddress("PYTH")
  )[0];

}

export function deriveOfflineFixtureRound(
  market: "DOGE/USD" | "SOL/USD"
): PublicKey {

  if (
    market !== "DOGE/USD" &&
    market !== "SOL/USD"
  ) {
    throw new Error("INVALID_FIXTURE_MARKET");
  }

  return fixtureKey(
    "round",
    [Buffer.from(market)]
  );

}

function registryIndex(
  value: unknown
): bigint {

  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]{0,19})(?![\s\S])/.test(value)
  ) {
    throw new Error("INVALID_FIXTURE_REGISTRY_INDEX");
  }

  const parsed = BigInt(value);

  if (
    parsed >
    BigInt("18446744073709551615")
  ) {
    throw new Error("FIXTURE_REGISTRY_INDEX_OVERFLOW");
  }

  return parsed;

}

export function prepareOfflinePrediction(
  input: unknown,
  context: unknown
) {

  // This module is deliberately not exposed
  // through an API or a wallet adapter.

  if (
    config.network !== "devnet" ||
    config.safety.monetaryOperationsEnabled !== false ||
    config.safety.liveOracleValidated !== false ||
    config.safety.mainnetEnabled !== false
  ) {
    throw new Error("OFFLINE_FIXTURE_MODE_REQUIRED");
  }

  const intent = validatePredictionIntent(input);

  const c = asRecord(context);

  if (
    c.mode !== "OFFLINE_FIXTURE_ONLY" ||
    c.network !== "devnet"
  ) {
    throw new Error("INVALID_FIXTURE_MODE");
  }

  if (
    c.market !== "DOGE/USD" &&
    c.market !== "SOL/USD"
  ) {
    throw new Error("INVALID_FIXTURE_MARKET");
  }

  const market = c.market;

  const round =
    deriveOfflineFixtureRound(market);

  if (
    intent.round !== round.toBase58()
  ) {
    throw new Error("NON_FIXTURE_ROUND");
  }

  const user = new PublicKey(intent.wallet);

  const base = {
    asset: intent.asset,
    user,
    round,
    direction: intent.direction as "UP" | "DOWN",
    amount: intent.amount,
  };

  let buildInput:
    Parameters<
      typeof buildOfflinePredictionTransaction
    >[0];

  if (intent.asset === "SOL") {

    exactFields(c,[
      "mode",
      "network",
      "market",
      "registryIndex",
    ]);

    buildInput = {
      ...base,
      registryIndex:
        registryIndex(c.registryIndex),
    };

  } else {

    exactFields(c,[
      "mode",
      "network",
      "market",
    ]);

    const assetSeed =
      Buffer.from(intent.asset);

    const source = fixtureKey(
      "source",
      [
        assetSeed,
        user.toBuffer(),
      ]
    );

    const custody = fixtureKey(
      "custody",
      [
        assetSeed,
        round.toBuffer(),
      ]
    );

    if (source.equals(custody)) {
      throw new Error("FIXTURE_ACCOUNT_ALIAS");
    }

    buildInput = {
      ...base,
      source,
      custody,
    };

  }

  const prepared =
    buildOfflinePredictionTransaction(
      buildInput
    );

  verifyOfflineTransaction(
    buildInput,
    prepared.bytes
  );

  if (
    prepared.asset !== intent.asset ||
    prepared.amount !== intent.baseUnits ||
    prepared.direction !== intent.monetaryDirection ||
    prepared.mode !== "OFFLINE_FIXTURE_ONLY" ||
    prepared.broadcastAllowed !== false ||
    prepared.instructionCount !==
      (intent.asset === "SOL" ? 4 : 3) ||
    prepared.size !== prepared.bytes.length ||
    prepared.size <= 0 ||
    prepared.size > 1232
  ) {
    throw new Error("PREPARATION_BINDING_FAILED");
  }

  // Return metadata only.
  // Do not expose transaction bytes.

  return {
    ok: true as const,
    network: "devnet" as const,
    mode: "OFFLINE_FIXTURE_ONLY" as const,
    market,
    asset: intent.asset,
    wallet: intent.wallet,
    round: intent.round,
    direction: intent.direction,
    amount: intent.amount,
    baseUnits: intent.baseUnits,
    instructionCount:
      prepared.instructionCount,
    serializedSize: prepared.size,
    offlineConstructionVerified: true as const,
    liveTransactionPrepared: false as const,
    activeRoundVerified: false as const,
    liveAccountsVerified: false as const,
    liveSimulationVerified: false as const,
    monetaryOperationsEnabled: false as const,
    predictionAuthorized: false as const,
    settlementAuthorized: false as const,
    signingAuthorized: false as const,
    broadcastAllowed: false as const,
    mainnetEnabled: false as const,
  };

}
