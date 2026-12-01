import {
  MEMEDICTIONS_DEVNET as config,
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

const U64_MAX = BigInt(
  "18446744073709551615"
);

export function parseMonetaryAmount(
  asset: MonetaryAsset,
  input: string
): bigint {

  if (
    !Object.prototype.hasOwnProperty.call(
      config.assets,
      asset
    )
  ) {
    throw new Error("UNSUPPORTED_ASSET");
  }

  if (
    typeof input !== "string" ||
    input.length === 0 ||
    input.length > 32 ||
    !/^(0|[1-9]\d*)(\.\d+)?$/.test(input)
  ) {
    throw new Error("INVALID_AMOUNT");
  }

  const decimals =
    config.assets[asset].decimals;

  const [whole, fraction = ""] =
    input.split(".");

  if (fraction.length > decimals) {
    throw new Error("EXCESS_DECIMAL_PRECISION");
  }

  const scale =
    BigInt(10) ** BigInt(decimals);

  const amount =
    BigInt(whole) * scale +
    BigInt(fraction.padEnd(decimals, "0"));

  if (amount <= BigInt(0)) {
    throw new Error("ZERO_AMOUNT");
  }

  if (amount > U64_MAX) {
    throw new Error("U64_OVERFLOW");
  }

  return amount;
}

export function formatMonetaryAmount(
  asset: MonetaryAsset,
  amount: bigint
): string {

  if (
    !Object.prototype.hasOwnProperty.call(
      config.assets,
      asset
    )
  ) {
    throw new Error("UNSUPPORTED_ASSET");
  }

  if (
    typeof amount !== "bigint" ||
    amount < BigInt(0) ||
    amount > U64_MAX
  ) {
    throw new Error("INVALID_BASE_UNITS");
  }

  const decimals =
    config.assets[asset].decimals;

  const scale =
    BigInt(10) ** BigInt(decimals);

  const whole = amount / scale;

  const fraction = (amount % scale)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");

  return fraction
    ? `${whole}.${fraction}`
    : whole.toString();
}

export function encodeMonetaryU64(
  amount: bigint
): Buffer {

  if (
    typeof amount !== "bigint" ||
    amount <= BigInt(0) ||
    amount > U64_MAX
  ) {
    throw new Error("INVALID_U64_AMOUNT");
  }

  const bytes = Buffer.alloc(8);

  bytes.writeBigUInt64LE(amount);

  return bytes;
}

export function assertMonetaryOperationsEnabled(): void {

  if (!config.safety.monetaryOperationsEnabled) {

    throw new Error(
      "MONETARY_OPERATIONS_DISABLED"
    );

  }

  if (!config.safety.liveOracleValidated) {

    throw new Error(
      "LIVE_ORACLE_NOT_VALIDATED"
    );

  }

}
