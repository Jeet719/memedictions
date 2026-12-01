import {
  Connection,
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
} from "@solana/web3.js";

import {
  MEMEDICTIONS_DEVNET as config,
  programAddress,
  mintAddress,
} from "./memedictions-devnet-v3";

import {
  validateStableMint,
} from "./memedictions-account-validation-v3";

const LOADER = new PublicKey(
  "BPFLoaderUpgradeab1e11111111111111111111111"
);

const SYSVAR_OWNER = new PublicKey(
  "Sysvar1111111111111111111111111111111111111"
);

export async function assertDevnetGenesis(
  connection: Connection
): Promise<void> {

  const genesis =
    await connection.getGenesisHash();

  if (genesis !== config.genesisHash) {
    throw new Error("DEVNET_GENESIS_MISMATCH");
  }
}

export async function readDevnetAccounts(
  connection: Connection,
  addresses: PublicKey[],
  minimumSlot?: number
) {

  if (
    addresses.length === 0 ||
    addresses.length > 100
  ) {
    throw new Error("INVALID_ACCOUNT_BATCH");
  }

  if (
    new Set(
      addresses.map(a => a.toBase58())
    ).size !== addresses.length
  ) {
    throw new Error("DUPLICATE_RPC_ADDRESS");
  }

  if (
    minimumSlot !== undefined &&
    (
      !Number.isSafeInteger(minimumSlot) ||
      minimumSlot < 0
    )
  ) {
    throw new Error("INVALID_MINIMUM_SLOT");
  }

  await assertDevnetGenesis(connection);

  const response =
    await connection.getMultipleAccountsInfoAndContext(
      addresses,
      {
        commitment: "finalized",
        ...(minimumSlot === undefined
          ? {}
          : { minContextSlot: minimumSlot }),
      }
    );

  if (
    !Number.isSafeInteger(response.context.slot) ||
    response.context.slot < 0
  ) {
    throw new Error("INVALID_RPC_CONTEXT");
  }

  if (
    minimumSlot !== undefined &&
    response.context.slot < minimumSlot
  ) {
    throw new Error("STALE_RPC_CONTEXT");
  }

  if (response.value.length !== addresses.length) {
    throw new Error("RPC_ACCOUNT_COUNT_MISMATCH");
  }

  return {
    slot: response.context.slot,
    accounts: response.value,
  };
}

export function decodeSolanaClock(
  account: Awaited<
    ReturnType<Connection["getAccountInfo"]>
  >
) {

  if (!account) {
    throw new Error("CLOCK_NOT_FOUND");
  }

  if (
    !account.owner.equals(SYSVAR_OWNER) ||
    account.executable ||
    account.data.length !== 40
  ) {
    throw new Error("INVALID_CLOCK_ACCOUNT");
  }

  const slot =
    account.data.readBigUInt64LE(0);

  const unixTimestamp =
    account.data.readBigInt64LE(32);

  if (unixTimestamp <= BigInt(0)) {
    throw new Error("INVALID_CLOCK_TIMESTAMP");
  }

  return {
    slot,
    unixTimestamp,
  };
}

export async function inspectDevnetInfrastructure(
  connection: Connection
) {

  const assets = [
    "PYTH",
    "SOL",
    "USDC",
    "USDT",
  ] as const;

  const programs =
    assets.map(asset => programAddress(asset));

  const usdcMint = mintAddress("USDC");
  const usdtMint = mintAddress("USDT");

  if (!usdcMint || !usdtMint) {
    throw new Error("MINT_CONFIGURATION_MISSING");
  }

  const result = await readDevnetAccounts(
    connection,
    [
      ...programs,
      usdcMint,
      usdtMint,
      SYSVAR_CLOCK_PUBKEY,
    ]
  );

  const programResults =
    assets.map((asset, index) => {

      const account =
        result.accounts[index];

      if (
        !account ||
        !account.executable ||
        !account.owner.equals(LOADER) ||
        account.data.length !== 36 ||
        account.data.readUInt32LE(0) !== 2
      ) {
        throw new Error(
          "INVALID_DEPLOYED_PROGRAM_" + asset
        );
      }

      return {
        asset,
        address: programs[index].toBase58(),
        executable: true,
      };
    });

  validateStableMint(
    "USDC", usdcMint, result.accounts[4]
  );

  validateStableMint(
    "USDT", usdtMint, result.accounts[5]
  );

  const clock =
    decodeSolanaClock(result.accounts[6]);

  return {
    network: "devnet",
    genesisVerified: true,
    contextSlot: result.slot,
    programs: programResults,
    mints: {
      USDC: usdcMint.toBase58(),
      USDT: usdtMint.toBase58(),
    },
    clock,
    mode: "READ_ONLY",
    monetaryOperationsEnabled: false,
  };
}
