import { createHash } from "node:crypto";

import {
  Connection,
  PublicKey,
} from "@solana/web3.js";

const PROGRAM = new PublicKey(
  "DE7zZXCuy1ZepDEwgnDDV3V7nSp3ye9P79C3YH2QaPu6"
);

const GENESIS =
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

const LIMIT = 128;

const DISC = createHash("sha256")
  .update("account:Round")
  .digest()
  .subarray(0, 8);

type InventoryEntry = {
  pubkey: PublicKey;
  account: {
    owner: PublicKey;
    executable: boolean;
    data: Buffer;
  };
};

type Inventory = {
  context: {
    slot: number;
  };
  value: readonly InventoryEntry[];
};

const safety = Object.freeze({
  network: "devnet" as const,
  mode: "READ_ONLY" as const,
  deployedSchemaVerified: false as const,
  activeRoundVerified: false as const,
  monetaryOperationsEnabled: false as const,
  signingAuthorized: false as const,
  broadcastAllowed: false as const,
});

function reject(code: string) {

  return {
    ...safety,
    ok: false as const,
    code,
    contextSlot: null,
    addresses: [],
  };
}

function validSlot(value: unknown): value is number {

  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

function base58(bytes: Buffer): string {

  const alphabet =
    "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

  let value = BigInt(
    "0x" + bytes.toString("hex")
  );

  let encoded = "";

  while (value > BigInt(0)) {

    encoded =
      alphabet[Number(value % BigInt(58))] +
      encoded;

    value /= BigInt(58);
  }

  for (const byte of bytes) {

    if (byte !== 0) break;

    encoded = "1" + encoded;
  }

  return encoded;
}

export function validateRoundInventory(
  inventory: Inventory,
  minContextSlot: number
) {

  if (
    !validSlot(minContextSlot) ||
    !inventory ||
    !inventory.context ||
    !validSlot(inventory.context.slot) ||
    inventory.context.slot < minContextSlot
  ) {

    return reject("INVALID_DISCOVERY_CONTEXT");

  }

  if (!Array.isArray(inventory.value)) {

    return reject("INVALID_DISCOVERY_INVENTORY");

  }

  if (inventory.value.length > LIMIT) {

    return reject("DISCOVERY_LIMIT_EXCEEDED");

  }

  const addresses: string[] = [];

  const seen = new Set<string>();

  try {

    for (const entry of inventory.value) {

      if (
        !entry.account.owner.equals(PROGRAM) ||
        entry.account.executable !== false ||
        !Buffer.isBuffer(entry.account.data) ||
        entry.account.data.length !== 8 ||
        !entry.account.data.equals(DISC)
      ) {

        return reject("INVALID_ROUND_ACCOUNT");

      }

      const address =
        entry.pubkey.toBase58();

      if (
        new PublicKey(address).toBase58() !==
        address
      ) {

        return reject("INVALID_ROUND_ADDRESS");

      }

      if (seen.has(address)) {

        return reject("DUPLICATE_ROUND_ADDRESS");

      }

      seen.add(address);

      addresses.push(address);
    }

  } catch {

    return reject("INVALID_ROUND_ACCOUNT");

  }

  addresses.sort();

  return {
    ...safety,
    ok: true as const,

    code: addresses.length === 0
      ? "NO_ROUNDS_DISCOVERED"
      : "ROUND_ADDRESSES_UNVERIFIED",

    contextSlot: inventory.context.slot,

    addresses,
  };
}

export async function discoverRoundAddresses(
  connection: Connection,
  minContextSlot: number
) {

  if (!validSlot(minContextSlot)) {

    return reject("INVALID_DISCOVERY_CONTEXT");

  }

  try {

    const genesis =
      await connection.getGenesisHash();

    if (genesis !== GENESIS) {

      return reject("INVALID_DEVNET_GENESIS");

    }

    const inventory =
      await connection.getProgramAccounts(
        PROGRAM,
        {
          commitment: "finalized",

          minContextSlot,

          withContext: true,

          filters: [
            {
              memcmp: {
                offset: 0,
                bytes: base58(DISC),
              },
            },
          ],

          dataSlice: {
            offset: 0,
            length: 8,
          },
        }
      );

    const result = validateRoundInventory(
      inventory,
      minContextSlot
    );

    if (
      await connection.getGenesisHash() !==
      GENESIS
    ) {

      return reject("INVALID_DEVNET_GENESIS");

    }

    return result;

  } catch {

    return reject("DISCOVERY_RPC_UNAVAILABLE");

  }
}
