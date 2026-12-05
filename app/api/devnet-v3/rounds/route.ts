import { NextResponse } from "next/server";

import {
  Connection,
  PublicKey,
} from "@solana/web3.js";

import {
  decodeRoundAccount,
  decodeRoundPolicy,
  decodeRoundResult,
} from "../../../../lib/memedictions-round-reader-v3";

import {
  discoverMarketRound,
} from "../../../../lib/memedictions-round-discovery-reader-v3";

import {
  classifyRoundState,
} from "../../../../lib/memedictions-round-classifier-v3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

const GENESIS =
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

const RPC = "https://api.devnet.solana.com";

function respond(
  data: Record<string, unknown>,
  status: number
) {

  return NextResponse.json(
    {
      ...data,
      network: "devnet",
      mode: "READ_ONLY",
      monetaryOperationsEnabled: false,
      mainnetEnabled: false,
      settlementAuthorized: false,
      predictionAuthorized: false,
      activeRoundVerified: false,
      deployedSchemaVerified: false,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function GET(request: Request) {

  const params =
    new URL(request.url).searchParams;

  const markets = params.getAll("market");
  const ids = params.getAll("roundId");

  if (
    markets.length !== 1 ||
    ids.length > 1 ||
    [...params.keys()].some(
      k => k !== "market" && k !== "roundId"
    )
  ) {

    return respond({
      ok: false,
      code: "INVALID_QUERY",
    }, 400);
  }

  const market = markets[0];
  const id = ids[0];

  if (
    market !== "DOGE/USD" &&
    market !== "SOL/USD"
  ) {

    return respond({
      ok: false,
      code: "INVALID_MARKET",
    }, 400);
  }

  if (ids.length === 0) {

    try {

      const deadline = AbortSignal.timeout(18000);

      const rpc = new Connection(RPC, {
        commitment: "finalized",
        disableRetryOnRateLimit: true,
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            signal: deadline,
          }),
      });

      const discovery = await discoverMarketRound(
        rpc,
        market
      );

      if (deadline.aborted || !discovery.ok) {

        return respond({
          ok: false,
          market,
          discoveryMode: "AUTOMATIC",
          code: deadline.aborted
            ? "ROUND_DISCOVERY_TIMEOUT"
            : discovery.code,
          roundId: null,
          state: "UNAVAILABLE",
          round: null,
          policy: null,
          result: null,
          candidate: null,
          phase: "UNAVAILABLE",
          clock: null,
          signingAuthorized: false,
          broadcastAllowed: false,
        }, 503);
      }

      return respond({
        ...discovery,
        discoveryMode: "AUTOMATIC",

        roundId:
          discovery.candidate?.roundId ?? null,

        state: discovery.candidate
          ? "ROUND_CANDIDATE_UNVERIFIED"
          : "ROUND_NOT_FOUND",

        signingAuthorized: false,
        broadcastAllowed: false,
      }, 200);

    } catch {

      return respond({
        ok: false,
        market,
        discoveryMode: "AUTOMATIC",
        code: "ROUND_DISCOVERY_UNAVAILABLE",
        roundId: null,
        state: "UNAVAILABLE",
        round: null,
        policy: null,
        result: null,
        candidate: null,
        phase: "UNAVAILABLE",
        clock: null,
        signingAuthorized: false,
        broadcastAllowed: false,
      }, 503);

    }
  }

  if (!/^(0|[1-9][0-9]{0,19})(?![\s\S])/.test(id)) {

    return respond({
      ok: false,
      code: "INVALID_ROUND_ID",
    }, 400);
  }

  const roundId = BigInt(id);

  if (
    roundId >
      BigInt("18446744073709551615")
  ) {

    return respond({
      ok: false,
      code: "INVALID_ROUND_ID",
    }, 400);
  }

  const seed = Buffer.alloc(8);

  seed.writeBigUInt64LE(roundId);

  const [roundAddress] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("pyth_round_v1"),
        AUTHORITY.toBuffer(),
        seed,
      ],
      PROGRAM
    );

  const [policyAddress] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("round_policy_v1"),
        roundAddress.toBuffer(),
      ],
      PROGRAM
    );

  const [resultAddress] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("round_result"),
        roundAddress.toBuffer(),
      ],
      PROGRAM
    );

  try {

    const rpc = new Connection(RPC, {
      commitment: "finalized",
      disableRetryOnRateLimit: true,
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: AbortSignal.timeout(8000),
        }),
    });

    if (await rpc.getGenesisHash() !== GENESIS) {
      throw new Error("NETWORK_MISMATCH");
    }

    const snapshot =
      await rpc.getMultipleAccountsInfoAndContext(
        [
          roundAddress,
          policyAddress,
          resultAddress,
          CLOCK,
        ],
        "finalized"
      );

    const [
      roundAccount,
      policyAccount,
      resultAccount,
      clockAccount,
    ] = snapshot.value;

    if (
      !clockAccount ||
      !clockAccount.owner.equals(SYSVAR_OWNER) ||
      clockAccount.executable ||
      clockAccount.data.length !== 40
    ) {
      throw new Error("INVALID_CHAIN_CLOCK");
    }

    const chainTime =
      clockAccount.data.readBigInt64LE(32);

    const chainSlot =
      clockAccount.data.readBigUInt64LE(0);

    if (
      chainTime <= BigInt(0) ||
      chainTime > BigInt(Number.MAX_SAFE_INTEGER) ||
      chainSlot <= BigInt(0) ||
      !Number.isSafeInteger(snapshot.context.slot) ||
      chainSlot > BigInt(snapshot.context.slot)
    ) {
      throw new Error("INVALID_CHAIN_CLOCK");
    }

    const clock = {
      unixTimestamp: Number(chainTime),
      slot: chainSlot.toString(),
      contextSlot: snapshot.context.slot,
      observedAt: new Date().toISOString(),
    };

    if (!roundAccount && !policyAccount &&
        !resultAccount) {

      return respond({
        ok: true,
        market,
        roundId: id,
        state: "ROUND_NOT_FOUND",
        round: null,
        policy: null,
        result: null,
        clock,
      }, 200);
    }

    if (!roundAccount || !policyAccount) {
      throw new Error("INCOMPLETE_ROUND");
    }

    const round = decodeRoundAccount(
      roundAddress,
      roundAccount
    );

    if (
      round.authority !== AUTHORITY.toBase58() ||
      round.roundId !== id ||
      round.market !== market
    ) {
      throw new Error("ROUND_IDENTITY_MISMATCH");
    }

    const policy = decodeRoundPolicy(
      policyAddress,
      policyAccount,
      round
    );

    const result = resultAccount
      ? decodeRoundResult(
          resultAddress,
          resultAccount,
          roundAddress
        )
      : null;

    if (
      result &&
      (
        result.authority !== round.authority ||
        result.openingPriceRaw !== round.openingPriceRaw
      )
    ) {
      throw new Error("RESULT_BINDING_MISMATCH");
    }

    const classification = classifyRoundState({
      round,
      policy,
      result,
      chainNow: clock.unixTimestamp,
    });

    return respond({
      ok: true,
      market,
      roundId: id,
      ...classification,
      round,
      policy,
      result,
      clock,
      classificationBasis: "FINALIZED_ACCOUNT_SNAPSHOT",
    }, 200);

  } catch {

    return respond({
      ok: false,
      market,
      roundId: id,
      code: "ROUND_DATA_UNAVAILABLE",
      round: null,
      policy: null,
      result: null,
      clock: null,
    }, 503);
  }
}
