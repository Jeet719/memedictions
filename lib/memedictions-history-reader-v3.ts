import {
  Connection,
  PublicKey,
  type AccountInfo,
} from "@solana/web3.js";

import {
  MEMEDICTIONS_DEVNET as config,
  programAddress,
  type MonetaryAsset,
} from "./memedictions-devnet-v3";

import {
  positionDiscriminator,
  decodePositionCandidate,
} from "./memedictions-history-decoder-v3";

import {
  decodeHistoryVaultCandidate,
  bindHistoryCandidate,
} from "./memedictions-history-binding-v3";

import {
  deriveHistoryResultAddress,
  inspectHistoryOutcome,
} from "./memedictions-history-outcome-v3";

const CLOCK_ADDRESS = new PublicKey(
  "SysvarC1ock11111111111111111111111111111111"
);

const SYSVAR_OWNER = new PublicKey(
  "Sysvar1111111111111111111111111111111111111"
);

export function validateHistoryClock(
  account: AccountInfo<Buffer> | null,
  contextSlot: number
): number {

  if (
    !account ||
    !account.owner.equals(SYSVAR_OWNER) ||
    account.executable ||
    !Buffer.isBuffer(account.data) ||
    account.data.length !== 40 ||
    !Number.isSafeInteger(contextSlot) ||
    contextSlot <= 0
  ) {
    throw new Error("INVALID_HISTORY_CLOCK_ACCOUNT");
  }

  const slot =
    account.data.readBigUInt64LE(0);

  const timestamp =
    account.data.readBigInt64LE(32);

  if (
    slot <= BigInt(0) ||
    slot > BigInt(contextSlot) ||
    timestamp <= BigInt(0) ||
    timestamp > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new Error("INVALID_HISTORY_CLOCK_DATA");
  }

  return Number(timestamp);

}

export function historyDisplayState(
  resultPresent: boolean,
  outcomeCandidate: unknown
) {

  if (resultPresent === false) {

    if (outcomeCandidate !== null) {
      throw new Error("INCONSISTENT_HISTORY_RESULT");
    }

    return "RESULT_NOT_OBSERVED" as const;

  }

  if (
    resultPresent !== true ||
    (
      outcomeCandidate !== "UP" &&
      outcomeCandidate !== "DOWN" &&
      outcomeCandidate !== "TIE"
    )
  ) {
    throw new Error("INVALID_HISTORY_OUTCOME");
  }

  return "RESULT_CANDIDATE_UNVERIFIED" as const;

}

const ASSETS: MonetaryAsset[] = [
  "SOL",
  "USDC",
  "USDT",
];

const MAX_POSITIONS_PER_ASSET = 32;

const SAFETY = {
  deployedSchemaVerified: false,
  historyComplete: false,
  outcomeVerified: false,
  payoutVerified: false,
  monetaryOperationsEnabled: false,
  predictionAuthorized: false,
  settlementAuthorized: false,
  signingAuthorized: false,
  broadcastAllowed: false,
  mainnetEnabled: false,
} as const;

type LocatedAccount = {
  address: PublicKey;
  account: AccountInfo<Buffer>;
};

type HistoryOutcome =
  ReturnType<typeof inspectHistoryOutcome>;

type HistoryCandidate =
  ReturnType<typeof bindHistoryCandidate> & {
    snapshotContextSlot: number;
    observedChainTime: number;
    outcome: HistoryOutcome;
    displayState: ReturnType<typeof historyDisplayState>;
  };

export function validateHistoryWallet(
  value: unknown
): PublicKey {

  if (
    typeof value !== "string" ||
    value.length < 32 ||
    value.length > 44 ||
    value.trim() !== value
  ) {
    throw new Error("INVALID_HISTORY_WALLET");
  }

  const key = new PublicKey(value);

  if (
    key.toBase58() !== value ||
    !PublicKey.isOnCurve(key.toBytes())
  ) {
    throw new Error("INVALID_HISTORY_WALLET");
  }

  return key;

}

export function historyPositionFilters(
  asset: MonetaryAsset,
  wallet: PublicKey
) {

  return [
    {
      memcmp: {
        offset: 0,
        bytes: positionDiscriminator(asset)
          .toString("base64"),
        encoding: "base64" as const,
      },
    },
    {
      memcmp: {
        offset: 40,
        bytes: wallet.toBase58(),
      },
    },
  ];

}

export function validateHistoryInventory(
  asset: MonetaryAsset,
  wallet: PublicKey,
  accounts: LocatedAccount[]
) {

  if (
    !Array.isArray(accounts) ||
    accounts.length > MAX_POSITIONS_PER_ASSET
  ) {
    throw new Error("HISTORY_INVENTORY_LIMIT");
  }

  const seen = new Set<string>();

  for (const item of accounts) {

    const address =
      item.address.toBase58();

    if (seen.has(address)) {
      throw new Error("DUPLICATE_HISTORY_POSITION");
    }

    seen.add(address);

    const account = item.account;

    if (
      !account.owner.equals(
        programAddress(asset)
      ) ||
      account.executable ||
      !Buffer.isBuffer(account.data) ||
      account.data.length < 72
    ) {
      throw new Error("INVALID_HISTORY_ACCOUNT");
    }

    if (
      !account.data.subarray(0,8)
        .equals(positionDiscriminator(asset))
    ) {
      throw new Error("HISTORY_DISCRIMINATOR_MISMATCH");
    }

    if (
      !account.data.subarray(40,72)
        .equals(wallet.toBuffer())
    ) {
      throw new Error("HISTORY_WALLET_MISMATCH");
    }

  }

  return accounts;

}

async function readAccounts(
  connection: Connection,
  addresses: PublicKey[],
  minContextSlot: number
) {

  if (
    addresses.length === 0 ||
    addresses.length > 100
  ) {
    throw new Error("INVALID_HISTORY_BATCH");
  }

  const response =
    await connection.getMultipleAccountsInfoAndContext(
      addresses,
      {
        commitment: "finalized",
        minContextSlot,
      }
    );

  if (
    !Number.isSafeInteger(
      response.context.slot
    ) ||
    response.context.slot < minContextSlot ||
    response.value.length !== addresses.length
  ) {
    throw new Error("INVALID_HISTORY_CONTEXT");
  }

  return response;

}

export async function readWalletHistory(
  walletAddress: string
) {

  const wallet =
    validateHistoryWallet(walletAddress);

  const deadline = Date.now() + 45000;

  const connection = new Connection(
    config.rpc,
    {
      commitment: "finalized",
      disableRetryOnRateLimit: true,

      fetch: (input,init) => {

        const remaining =
          deadline - Date.now();

        if (remaining <= 0) {
          throw new Error("HISTORY_TIMEOUT");
        }

        return fetch(input,{
          ...init,
          signal: AbortSignal.timeout(
            Math.min(remaining,15000)
          ),
        });

      },
    }
  );

  if (
    await connection.getGenesisHash() !==
    config.genesisHash
  ) {
    throw new Error("INVALID_HISTORY_NETWORK");
  }

  const candidates: HistoryCandidate[] = [];

  const observations: Array<{
    asset: MonetaryAsset;
    contextSlot: number;
    discovered: number;
    boundCandidates: number;
    resultCandidates: number;
    resultsNotObserved: number;
    unresolved: number;
    observedLengths: number[];
    errors: string[];
  }> = [];

  let contextSlot = 0;

  const oracleProgram =
    programAddress("PYTH");

  for (const asset of ASSETS) {

    const inventory =
      await connection.getProgramAccounts(
        programAddress(asset),
        {
          commitment: "finalized",
          withContext: true,
          ...(contextSlot > 0
            ? {minContextSlot: contextSlot}
            : {}),
          filters: historyPositionFilters(
            asset,wallet
          ),
        }
      );

    if (
      !Number.isSafeInteger(
        inventory.context.slot
      ) ||
      inventory.context.slot <= 0 ||
      inventory.context.slot < contextSlot
    ) {
      throw new Error("INVALID_INVENTORY_CONTEXT");
    }

    contextSlot =
      inventory.context.slot;

    const positions =
      validateHistoryInventory(
        asset,
        wallet,
        inventory.value.map(item => ({
          address: item.pubkey,
          account: item.account,
        }))
      );

    const observation = {
      asset,
      contextSlot,
      discovered: positions.length,
      boundCandidates: 0,
      resultCandidates: 0,
      resultsNotObserved: 0,
      unresolved: 0,

      observedLengths: [
        ...new Set(
          positions.map(
            p => p.account.data.length
          )
        ),
      ],

      errors: [] as string[],
    };

    for (const position of positions) {

      try {

        const decoded =
          decodePositionCandidate(
            asset,
            position.address,
            position.account,
            wallet
          );

        const vaultAddress =
          new PublicKey(decoded.vault);

        const vaultSnapshot =
          await readAccounts(
            connection,
            [vaultAddress],
            contextSlot
          );

        contextSlot =
          vaultSnapshot.context.slot;

        const vaultAccount =
          vaultSnapshot.value[0];

        if (!vaultAccount) {
          throw new Error("HISTORY_VAULT_MISSING");
        }

        const vault =
          decodeHistoryVaultCandidate(
            asset,
            vaultAddress,
            vaultAccount
          );

        const roundAddress =
          new PublicKey(vault.round);

        const [policyAddress] =
          PublicKey.findProgramAddressSync(
            [
              Buffer.from("round_policy_v1"),
              roundAddress.toBuffer(),
            ],
            oracleProgram
          );

        const resultAddress =
          deriveHistoryResultAddress(
            roundAddress
          );

        // Re-read all six accounts in a
        // single finalized RPC snapshot.

        const snapshot =
          await readAccounts(
            connection,
            [
              position.address,
              vaultAddress,
              roundAddress,
              policyAddress,
              resultAddress,
              CLOCK_ADDRESS,
            ],
            contextSlot
          );

        contextSlot =
          snapshot.context.slot;

        const [
          p,v,r,policy,result,clock
        ] = snapshot.value;

        if (!p || !v || !r || !policy) {
          throw new Error("HISTORY_BINDING_ACCOUNT_MISSING");
        }

        const candidate =
          bindHistoryCandidate(
            asset,
            wallet,
            {
              address: position.address,
              account: p,
            },
            {
              address: vaultAddress,
              account: v,
            },
            {
              address: roundAddress,
              account: r,
            },
            {
              address: policyAddress,
              account: policy,
            }
          );

        const observedChainTime =
          validateHistoryClock(
            clock,
            snapshot.context.slot
          );

        const outcome =
          inspectHistoryOutcome(
            {
              address: roundAddress,
              account: r,
            },
            {
              address: policyAddress,
              account: policy,
            },
            result === null
              ? null
              : {
                  address: resultAddress,
                  account: result,
                },
            observedChainTime
          );

        if (
          outcome.roundAddress !==
            candidate.roundAddress ||
          outcome.roundId !==
            candidate.roundId ||
          outcome.market !==
            candidate.market ||
          outcome.startTime !==
            candidate.startTime ||
          outcome.closingTime !==
            candidate.closingTime ||
          outcome.bettingDeadline !==
            candidate.bettingDeadline
        ) {
          throw new Error(
            "HISTORY_OUTCOME_BINDING_MISMATCH"
          );
        }

        const displayState =
          historyDisplayState(
            outcome.resultPresent,
            outcome.outcomeCandidate
          );

        candidates.push({
          ...candidate,
          snapshotContextSlot:
            snapshot.context.slot,
          observedChainTime,
          outcome,
          displayState,
        });

        observation.boundCandidates++;

        if (outcome.resultPresent) {
          observation.resultCandidates++;
        } else {
          observation.resultsNotObserved++;
        }

      } catch (error) {

        observation.unresolved++;

        const code =
          error instanceof Error &&
          /^[A-Z0-9_]{1,100}$/.test(
            error.message
          )
            ? error.message
            : "HISTORY_CANDIDATE_UNRESOLVED";

        observation.errors.push(code);

      }

    }

    observations.push(observation);

  }

  if (
    await connection.getGenesisHash() !==
    config.genesisHash
  ) {
    throw new Error("HISTORY_NETWORK_CHANGED");
  }

  const discovered =
    observations.reduce(
      (sum,row) => sum+row.discovered,
      0
    );

  const unresolved =
    observations.reduce(
      (sum,row) => sum+row.unresolved,
      0
    );

  if (
    discovered !==
    candidates.length + unresolved
  ) {
    throw new Error("HISTORY_ACCOUNTING_MISMATCH");
  }

  const resultCandidates =
    observations.reduce(
      (sum,row) => sum+row.resultCandidates,
      0
    );

  const resultsNotObserved =
    observations.reduce(
      (sum,row) => sum+row.resultsNotObserved,
      0
    );

  if (
    candidates.length !==
    resultCandidates + resultsNotObserved
  ) {
    throw new Error(
      "HISTORY_RESULT_ACCOUNTING_MISMATCH"
    );
  }

  candidates.sort(
    (a,b) =>
      b.closingTime-a.closingTime ||
      a.address.localeCompare(b.address)
  );

  return {
    ok: true as const,
    network: "devnet" as const,
    mode: "READ_ONLY" as const,
    wallet: wallet.toBase58(),
    contextSlot,
    observedAt: new Date().toISOString(),

    state: unresolved > 0
      ? "PARTIAL_UNVERIFIED"
      : discovered === 0
        ? "NO_MATCHING_POSITIONS_OBSERVED"
        : "CANDIDATES_UNVERIFIED",

    discovered,
    unresolved,
    resultCandidates,
    resultsNotObserved,
    candidates,
    observations,

    inventoryQueryCompleted: true as const,

    ...SAFETY,
  };

}
