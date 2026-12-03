import { PublicKey } from "@solana/web3.js";

const TOKEN_PROGRAM = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);

const ZERO = BigInt(0);

const MAX_U64 =
  BigInt("18446744073709551615");

type TokenAccountInput = {
  address: PublicKey;
  owner: PublicKey;
  executable: boolean;
  data: Buffer;
};

function reject(code: string) {

  return {
    ok: false as const,
    code,
    candidateAmountRaw: null,
    spendableBalanceVerified: false,
    monetaryOperationsEnabled: false,
    signingAuthorized: false,
    broadcastAllowed: false,
  };
}

export function inspectTokenSource(
  account: TokenAccountInput,
  wallet: PublicKey,
  mint: PublicKey
) {

  if (!account.owner.equals(TOKEN_PROGRAM)) {
    return reject("INVALID_TOKEN_PROGRAM");
  }

  if (account.executable) {
    return reject("EXECUTABLE_ACCOUNT");
  }

  const data = account.data;

  if (
    !Buffer.isBuffer(data) ||
    data.length !== 165
  ) {
    return reject("INVALID_ACCOUNT_LAYOUT");
  }

  const actualMint =
    new PublicKey(data.subarray(0, 32));

  const actualOwner =
    new PublicKey(data.subarray(32, 64));

  if (!actualMint.equals(mint)) {
    return reject("MINT_MISMATCH");
  }

  if (!actualOwner.equals(wallet)) {
    return reject("WALLET_OWNER_MISMATCH");
  }

  const amount = data.readBigUInt64LE(64);

  const delegateOption =
    data.readUInt32LE(72);

  const state = data.readUInt8(108);

  const nativeOption =
    data.readUInt32LE(109);

  const delegatedAmount =
    data.readBigUInt64LE(121);

  const closeAuthorityOption =
    data.readUInt32LE(129);

  if (state === 2) {
    return reject("FROZEN_ACCOUNT");
  }

  if (state !== 1) {
    return reject("ACCOUNT_NOT_INITIALIZED");
  }

  if (
    delegateOption > 1 ||
    nativeOption > 1 ||
    closeAuthorityOption > 1
  ) {
    return reject("INVALID_ACCOUNT_OPTIONS");
  }

  if (
    delegateOption !== 0 ||
    delegatedAmount !== ZERO
  ) {
    return reject("DELEGATED_ACCOUNT");
  }

  if (nativeOption !== 0) {
    return reject("NATIVE_TOKEN_ACCOUNT");
  }

  if (closeAuthorityOption === 1) {

    const authority = new PublicKey(
      data.subarray(133, 165)
    );

    if (!authority.equals(wallet)) {
      return reject("EXTERNAL_CLOSE_AUTHORITY");
    }
  }

  return {
    ok: true as const,
    code: "TOKEN_SOURCE_CANDIDATE",
    address: account.address.toBase58(),
    candidateAmountRaw: amount.toString(),
    spendableBalanceVerified: false,
    monetaryOperationsEnabled: false,
    signingAuthorized: false,
    broadcastAllowed: false,
  };
}

export function selectTokenSource(
  accounts: TokenAccountInput[],
  wallet: PublicKey,
  mint: PublicKey,
  requestedRaw: string
) {

  if (
    typeof requestedRaw !== "string" ||
    !/^[1-9][0-9]{0,19}(?![\s\S])/.test(requestedRaw)
  ) {
    return reject("INVALID_REQUESTED_AMOUNT");
  }

  const requested = BigInt(requestedRaw);

  if (requested > MAX_U64) {
    return reject("INVALID_REQUESTED_AMOUNT");
  }

  const seen = new Set<string>();

  let total = ZERO;

  let largest = ZERO;

  let selected: string | null = null;

  for (const account of accounts) {

    const address =
      account.address.toBase58();

    if (seen.has(address)) {
      return reject("DUPLICATE_TOKEN_ACCOUNT");
    }

    seen.add(address);

    const result = inspectTokenSource(
      account,
      wallet,
      mint
    );

    if (!result.ok) continue;

    const amount = BigInt(
      result.candidateAmountRaw
    );

    total += amount;

    if (
      amount > largest ||
      (
        amount === largest &&
        selected !== null &&
        address < selected
      )
    ) {
      largest = amount;
      selected = address;
    }
  }

  if (total > MAX_U64) {
    return reject("AGGREGATE_AMOUNT_OVERFLOW");
  }

  if (largest < requested || !selected) {

    return {
      ...reject(
        total >= requested
          ? "FRAGMENTED_TOKEN_BALANCE"
          : "INSUFFICIENT_CANDIDATE_BALANCE"
      ),
      aggregateCandidateRaw: total.toString(),
      largestCandidateRaw: largest.toString(),
    };
  }

  return {
    ok: true as const,
    code: "SINGLE_SOURCE_CANDIDATE_FOUND",
    selectedAddress: selected,
    aggregateCandidateRaw: total.toString(),
    largestCandidateRaw: largest.toString(),
    spendableBalanceVerified: false,
    monetaryOperationsEnabled: false,
    signingAuthorized: false,
    broadcastAllowed: false,
  };
}
