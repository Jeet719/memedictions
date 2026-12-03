import { createHash } from "node:crypto";

import { PublicKey } from "@solana/web3.js";

const PROGRAM = new PublicKey(
  "DE7zZXCuy1ZepDEwgnDDV3V7nSp3ye9P79C3YH2QaPu6"
);

type Account = {
  owner: PublicKey;
  executable: boolean;
  data: Buffer;
};

function discriminator(name: string) {

  return createHash("sha256")
    .update("account:" + name)
    .digest()
    .subarray(0, 8);
}

function assertAccount(
  account: Account,
  name: string
) {

  if (
    !account.owner.equals(PROGRAM) ||
    account.executable
  ) {
    throw new Error("INVALID_ACCOUNT_OWNER");
  }

  if (
    account.data.length < 8 ||
    !account.data.subarray(0, 8)
      .equals(discriminator(name))
  ) {
    throw new Error("INVALID_DISCRIMINATOR");
  }
}

class Reader {

  private offset = 8;

  constructor(
    private readonly data: Buffer
  ) {}

  take(length: number): Buffer {

    if (
      !Number.isSafeInteger(length) ||
      length < 0 ||
      this.offset + length > this.data.length
    ) {
      throw new Error("TRUNCATED_ACCOUNT");
    }

    const value = this.data.subarray(
      this.offset,
      this.offset + length
    );

    this.offset += length;

    return value;
  }

  pubkey() {
    return new PublicKey(this.take(32));
  }

  u64() {
    return this.take(8).readBigUInt64LE();
  }

  i64() {
    return this.take(8).readBigInt64LE();
  }

  u32() {
    return this.take(4).readUInt32LE();
  }

  u8() {
    return this.take(1)[0];
  }

  market() {

    const length = this.u32();

    if (length < 1 || length > 16) {
      throw new Error("INVALID_MARKET_LENGTH");
    }

    const value = new TextDecoder(
      "utf-8",
      { fatal: true }
    ).decode(this.take(length));

    if (
      value !== "DOGEUSD" &&
      value !== "SOLUSD"
    ) {
      throw new Error("INVALID_MARKET");
    }

    return value === "DOGEUSD"
      ? "DOGE/USD" as const
      : "SOL/USD" as const;
  }
}

export function decodeRoundAccount(
  address: PublicKey,
  account: Account
) {

  assertAccount(account, "Round");

  const r = new Reader(account.data);

  const authority = r.pubkey();
  const roundId = r.u64();
  const market = r.market();
  const closingTime = r.i64();
  const predictionCount = r.u64();
  const openingPrice = r.i64();
  const openingPriceTimestamp = r.i64();
  const bump = r.u8();
  const totalUp = r.u64();
  const totalDown = r.u64();
  const status = r.u8();

  const id = Buffer.alloc(8);

  id.writeBigUInt64LE(roundId);

  const [expected, expectedBump] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("pyth_round_v1"),
        authority.toBuffer(),
        id,
      ],
      PROGRAM
    );

  if (
    !address.equals(expected) ||
    bump !== expectedBump
  ) {
    throw new Error("NON_CANONICAL_ROUND");
  }

  if (
    closingTime <= BigInt(0) ||
    openingPrice <= BigInt(0) ||
    openingPriceTimestamp <= BigInt(0) ||
    openingPriceTimestamp > closingTime
  ) {
    throw new Error("INVALID_ROUND_VALUES");
  }

  return {
    address: address.toBase58(),
    authority: authority.toBase58(),
    roundId: roundId.toString(),
    market,
    closingTime: closingTime.toString(),
    predictionCount: predictionCount.toString(),
    openingPriceRaw: openingPrice.toString(),
    openingPriceTimestamp:
      openingPriceTimestamp.toString(),
    totalUpPoints: totalUp.toString(),
    totalDownPoints: totalDown.toString(),
    statusRaw: status,
    bump,
    purpose: "READ_ONLY" as const,
    monetaryOperationsEnabled: false,
  };
}

export function decodeRoundResult(
  address: PublicKey,
  account: Account,
  roundAddress: PublicKey
) {

  assertAccount(account, "RoundResult");

  const r = new Reader(account.data);

  const round = r.pubkey();
  const authority = r.pubkey();
  const openingPrice = r.i64();
  const closingPrice = r.i64();
  const outcome = r.u8();
  const closedAt = r.i64();
  const closingPriceTimestamp = r.i64();
  const bump = r.u8();

  const [expected, expectedBump] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("round_result"),
        roundAddress.toBuffer(),
      ],
      PROGRAM
    );

  if (
    !round.equals(roundAddress) ||
    !address.equals(expected) ||
    bump !== expectedBump
  ) {
    throw new Error("NON_CANONICAL_RESULT");
  }

  if (
    openingPrice <= BigInt(0) ||
    closingPrice <= BigInt(0) ||
    closedAt <= BigInt(0) ||
    closingPriceTimestamp <= BigInt(0) ||
    outcome > 2
  ) {
    throw new Error("INVALID_RESULT_VALUES");
  }

  return {
    address: address.toBase58(),
    round: round.toBase58(),
    authority: authority.toBase58(),
    openingPriceRaw: openingPrice.toString(),
    closingPriceRaw: closingPrice.toString(),
    outcomeRaw: outcome,
    closedAt: closedAt.toString(),
    closingPriceTimestamp:
      closingPriceTimestamp.toString(),
    bump,
    settlementAuthorized: false,
    purpose: "READ_ONLY" as const,
  };
}

export function decodeRoundPolicy(
  address: PublicKey,
  account: Account,
  round: ReturnType<typeof decodeRoundAccount>
) {

  assertAccount(account, "RoundPolicyV1");

  if (account.data.length !== 71) {
    throw new Error("INVALID_POLICY_LENGTH");
  }

  const r = new Reader(account.data);

  const roundAddress = r.pubkey();
  const version = r.u8();
  const marketCode = r.u8();
  const start = r.i64();
  const close = r.i64();
  const bettingDeadline = r.i64();
  const duration = r.u32();
  const bump = r.u8();

  const expectedRound =
    new PublicKey(round.address);

  if (!roundAddress.equals(expectedRound)) {
    throw new Error("CROSS_ROUND_POLICY");
  }

  const [expected, expectedBump] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("round_policy_v1"),
        roundAddress.toBuffer(),
      ],
      PROGRAM
    );

  if (
    !address.equals(expected) ||
    bump !== expectedBump
  ) {
    throw new Error("NON_CANONICAL_POLICY");
  }

  if (version !== 1) {
    throw new Error("INVALID_POLICY_VERSION");
  }

  if (
    marketCode !== 0 &&
    marketCode !== 1
  ) {
    throw new Error("INVALID_POLICY_MARKET");
  }

  const market =
    marketCode === 0
      ? "DOGE/USD" as const
      : "SOL/USD" as const;

  if (market !== round.market) {
    throw new Error("CROSS_MARKET_POLICY");
  }

  // This product version supports
  // five-minute rounds only.

  if (duration !== 300) {
    throw new Error("UNSUPPORTED_DURATION");
  }

  if (
    start <= BigInt(0) ||
    close - start !== BigInt(300) ||
    bettingDeadline - start !== BigInt(240) ||
    close - bettingDeadline !== BigInt(60)
  ) {
    throw new Error("INVALID_POLICY_TIMES");
  }

  if (close.toString() !== round.closingTime) {
    throw new Error("ROUND_CLOSE_MISMATCH");
  }

  // Reserve space for the contract's
  // seven-day recovery deadline.

  const maxI64 =
    BigInt("9223372036854775807");

  if (close > maxI64 - BigInt(604800)) {
    throw new Error("RECOVERY_TIME_OVERFLOW");
  }

  const maxSafe =
    BigInt(Number.MAX_SAFE_INTEGER);

  if (
    start > maxSafe ||
    close > maxSafe ||
    bettingDeadline > maxSafe
  ) {
    throw new Error("UNSAFE_DISPLAY_TIMESTAMP");
  }

  return {
    address: address.toBase58(),
    round: roundAddress.toBase58(),
    version,
    market,
    marketCode,
    start: Number(start),
    close: Number(close),
    bettingClose: Number(bettingDeadline),
    duration,
    bump,
    predictionWindowSeconds: 240,
    lockWindowSeconds: 60,
    purpose: "READ_ONLY" as const,
    monetaryOperationsEnabled: false,
  };
}
