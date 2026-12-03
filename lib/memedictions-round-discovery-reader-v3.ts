import {
  Connection,
  PublicKey,
} from "@solana/web3.js";

import {
  discoverRoundAddresses,
} from "./memedictions-round-inventory-v3";

import {
  decodeRoundAccount,
  decodeRoundPolicy,
  decodeRoundResult,
} from "./memedictions-round-reader-v3";

import {
  selectRoundCandidate,
} from "./memedictions-round-discovery-v3";

type Market = "DOGE/USD" | "SOL/USD";

type Candidate =
  Parameters<typeof selectRoundCandidate>[1][number];

const PROGRAM = new PublicKey(
  "DE7zZXCuy1ZepDEwgnDDV3V7nSp3ye9P79C3YH2QaPu6"
);

const AUTHORITY = new PublicKey(
  "HAv78VyWR7syQ6n9t9EGYnTdSY4LeDgnKZBktT6Exsgj"
);

const CLOCK = new PublicKey(
  "SysvarC1ock11111111111111111111111111111111"
);

const SYSVAR_OWNER = new PublicKey(
  "Sysvar1111111111111111111111111111111111111"
);

const LOADER = new PublicKey(
  "BPFLoaderUpgradeab1e11111111111111111111111"
);

const GENESIS =
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

// 32 rounds * 3 accounts + program + clock = 98.
// Keep all decoded accounts in one RPC batch.

const MAX_ROUNDS_PER_SNAPSHOT = 32;

const safety = Object.freeze({
  network: "devnet" as const,
  mode: "READ_ONLY" as const,
  deployedSchemaVerified: false as const,
  activeRoundVerified: false as const,
  monetaryOperationsEnabled: false as const,
  predictionAuthorized: false as const,
  settlementAuthorized: false as const,
  signingAuthorized: false as const,
  broadcastAllowed: false as const,
  mainnetEnabled: false as const,
});

function unavailable(
  market: Market,
  code: string
) {

  return {
    ...safety,
    ok: false as const,
    market,
    code,
    clock: null,
    inventorySlot: null,
    discoveredCount: null,
    candidate: null,
    phase: "UNAVAILABLE" as const,
    round: null,
    policy: null,
    result: null,
  };
}

export async function discoverMarketRound(
  connection: Connection,
  market: Market
) {

  if (
    market !== "DOGE/USD" &&
    market !== "SOL/USD"
  ) {

    return unavailable(
      market,"INVALID_MARKET"
    );

  }

  try {

    const minimumSlot =
      await connection.getSlot("finalized");

    const inventory =
      await discoverRoundAddresses(
        connection,
        minimumSlot
      );

    if (!inventory.ok) {

      return unavailable(
        market,inventory.code
      );

    }

    if (
      inventory.addresses.length >
      MAX_ROUNDS_PER_SNAPSHOT
    ) {

      return unavailable(
        market,
        "SNAPSHOT_CAPACITY_EXCEEDED"
      );

    }

    const groups =
      inventory.addresses.map(value => {

        const round = new PublicKey(value);

        const [policy] =
          PublicKey.findProgramAddressSync(
            [
              Buffer.from("round_policy_v1"),
              round.toBuffer(),
            ],
            PROGRAM
          );

        const [result] =
          PublicKey.findProgramAddressSync(
            [
              Buffer.from("round_result"),
              round.toBuffer(),
            ],
            PROGRAM
          );

        return {round,policy,result};
      });

    const keys = [
      PROGRAM,
      CLOCK,
      ...groups.flatMap(group => [
        group.round,
        group.policy,
        group.result,
      ]),
    ];

    if (
      keys.length > 100 ||
      new Set(
        keys.map(key => key.toBase58())
      ).size !== keys.length
    ) {

      return unavailable(
        market,"INVALID_BATCH_ADDRESSES"
      );

    }

    const snapshot =
      await connection
        .getMultipleAccountsInfoAndContext(
          keys,
          {
            commitment: "finalized",
            minContextSlot:
              inventory.contextSlot,
          }
        );

    if (
      !Number.isSafeInteger(
        snapshot.context.slot
      ) ||
      snapshot.context.slot <
        inventory.contextSlot ||
      snapshot.value.length !== keys.length
    ) {

      return unavailable(
        market,"INVALID_SNAPSHOT_CONTEXT"
      );

    }

    const [program,clockAccount] =
      snapshot.value;

    if (
      !program ||
      !program.owner.equals(LOADER) ||
      program.executable !== true ||
      program.data.length !== 36 ||
      program.data.readUInt32LE(0) !== 2
    ) {

      return unavailable(
        market,"INVALID_ROUND_PROGRAM"
      );

    }

    if (
      !clockAccount ||
      !clockAccount.owner.equals(SYSVAR_OWNER) ||
      clockAccount.executable !== false ||
      clockAccount.data.length !== 40
    ) {

      return unavailable(
        market,"INVALID_CHAIN_CLOCK"
      );

    }

    const chainTime =
      clockAccount.data.readBigInt64LE(32);

    const chainSlot =
      clockAccount.data.readBigUInt64LE(0);

    if (
      chainTime <= BigInt(0) ||
      chainTime > BigInt(Number.MAX_SAFE_INTEGER) ||
      chainSlot <= BigInt(0) ||
      chainSlot > BigInt(snapshot.context.slot)
    ) {

      return unavailable(
        market,"INVALID_CHAIN_CLOCK"
      );

    }

    const chainNow = Number(chainTime);

    const localNow =
      Math.floor(Date.now()/1000);

    if (
      localNow - chainNow > 90 ||
      chainNow - localNow > 5
    ) {

      return unavailable(
        market,"STALE_CHAIN_CLOCK"
      );

    }

    const candidates: Candidate[] = [];

    const decoded = new Map<
      string,
      {
        round: ReturnType<typeof decodeRoundAccount>;
        policy: ReturnType<typeof decodeRoundPolicy>;
        result: ReturnType<typeof decodeRoundResult> | null;
      }
    >();

    for (
      let i=0;
      i<groups.length;
      i++
    ) {

      const group = groups[i];

      const offset = 2+i*3;

      const roundAccount =
        snapshot.value[offset];

      const policyAccount =
        snapshot.value[offset+1];

      const resultAccount =
        snapshot.value[offset+2];

      if (!roundAccount || !policyAccount) {

        return unavailable(
          market,"INCOMPLETE_DISCOVERED_ROUND"
        );

      }

      const round = decodeRoundAccount(
        group.round,
        roundAccount
      );

      if (
        round.authority !==
        AUTHORITY.toBase58()
      ) {

        return unavailable(
          market,"UNTRUSTED_ROUND_AUTHORITY"
        );

      }

      const policy = decodeRoundPolicy(
        group.policy,
        policyAccount,
        round
      );

      const result = resultAccount
        ? decodeRoundResult(
            group.result,
            resultAccount,
            group.round
          )
        : null;

      if (
        result &&
        (
          result.authority !== round.authority ||
          result.openingPriceRaw !== round.openingPriceRaw ||
          BigInt(result.closedAt) < BigInt(policy.close) ||
          BigInt(result.closedAt) > chainTime ||
          BigInt(result.closingPriceTimestamp) >
            BigInt(result.closedAt) ||
          chainNow < policy.close
        )
      ) {

        return unavailable(
          market,"INVALID_RESULT_BINDING"
        );

      }

      candidates.push({
        address: round.address,
        authority: round.authority,
        roundId: round.roundId,
        market: round.market,
        startTime: policy.start,
        bettingDeadline: policy.bettingClose,
        closingTime: policy.close,
        durationSeconds: policy.duration,
        policyAddress: policy.address,
        resultPresent: result !== null,
      });

      decoded.set(
        round.address,
        {round,policy,result}
      );
    }

    const selected =
      selectRoundCandidate(
        market,
        candidates,
        chainNow
      );

    if (
      await connection.getGenesisHash() !==
      GENESIS
    ) {

      return unavailable(
        market,"INVALID_DEVNET_GENESIS"
      );

    }

    const normalAbsence = [
      "NO_ROUNDS_DISCOVERED",
      "NO_MARKET_ROUNDS",
      "NO_CURRENT_ROUND",
    ].includes(selected.code);

    if (!selected.ok && !normalAbsence) {

      return unavailable(
        market,selected.code
      );

    }

    const details = selected.candidate
      ? decoded.get(selected.candidate.address)
      : null;

    if (selected.ok && !details) {

      return unavailable(
        market,"CANDIDATE_BINDING_MISSING"
      );

    }

    return {
      ...safety,
      ok: true as const,
      market,

      code: selected.code,
      phase: selected.phase,
      candidate: selected.candidate,

      inventorySlot:
        inventory.contextSlot,

      discoveredCount:
        inventory.addresses.length,

      clock: {
        unixTimestamp: chainNow,
        slot: chainSlot.toString(),
        contextSlot: snapshot.context.slot,
        observedAt: new Date().toISOString(),
      },

      round: details?.round ?? null,
      policy: details?.policy ?? null,
      result: details?.result ?? null,
    };

  } catch {

    return unavailable(
      market,"ROUND_DISCOVERY_DATA_UNAVAILABLE"
    );

  }
}
