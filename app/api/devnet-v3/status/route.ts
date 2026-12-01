import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";

import {
  MEMEDICTIONS_DEVNET as config,
} from "../../../../lib/memedictions-devnet-v3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {

    const rpc = new Connection(
      config.rpc,
      "finalized"
    );

    const genesis = await rpc.getGenesisHash();

    if (genesis !== config.genesisHash) {
      throw new Error("Unexpected Solana network");
    }

    const loader = new PublicKey(
      "BPFLoaderUpgradeab1e11111111111111111111111"
    );

    const tokenProgram = new PublicKey(
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
    );

    const entries = Object.entries(config.programs);

    const addresses = entries.map(
      ([, address]) => new PublicKey(address)
    );

    const mintEntries = [
      ["USDC", config.assets.USDC],
      ["USDT_TEST", config.assets.USDT],
    ] as const;

    const mintAddresses = mintEntries.map(
      ([, asset]) => new PublicKey(asset.mint)
    );

    const accounts = await rpc.getMultipleAccountsInfo(
      [...addresses, ...mintAddresses],
      "finalized"
    );

    const programs = entries.map(
      ([asset, address], index) => {

        const account = accounts[index];

        const executable = Boolean(
          account?.executable &&
          account.owner.equals(loader)
        );

        return {
          asset,
          address,
          executable,
        };
      }
    );

    const mints = mintEntries.map(
      ([asset, definition], index) => {

        const account =
          accounts[addresses.length + index];

        const valid = Boolean(
          account &&
          account.owner.equals(tokenProgram) &&
          !account.executable &&
          account.data.length === 82 &&
          account.data[44] === definition.decimals &&
          account.data[45] === 1
        );

        return {
          asset,
          address: definition.mint,
          decimals: definition.decimals,
          valid,
          testOnly: true,
          supply: valid && account
            ? account.data
                .readBigUInt64LE(36)
                .toString()
            : null,
        };
      }
    );

    const infrastructureAvailable =
      programs.every(p => p.executable) &&
      mints.every(m => m.valid);

    return NextResponse.json(
      {
        network: config.network,
        genesisVerified: true,
        checkedAt: new Date().toISOString(),

        infrastructureAvailable,

        programs,
        mints,

        market: config.market,

        safety: {
          monetaryOperationsEnabled: false,
          liveOracleValidated: false,
          mainnetEnabled: false,
          reason: "LIVE_ORACLE_VALIDATION_PENDING",
        },

        mode: "READ_ONLY",
      },
      {
        status: infrastructureAvailable ? 200 : 503,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch {

    return NextResponse.json(
      {
        network: config.network,
        infrastructureAvailable: false,
        monetaryOperationsEnabled: false,
        error: "DEVNET_STATUS_UNAVAILABLE",
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
