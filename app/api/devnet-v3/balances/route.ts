import { NextRequest, NextResponse } from "next/server";

import {
  Connection,
  PublicKey,
} from "@solana/web3.js";

import {
  MEMEDICTIONS_DEVNET as config,
} from "../../../../lib/memedictions-devnet-v3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOKEN_PROGRAM = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);

function respond(
  data: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: NextRequest) {

  const address =
    request.nextUrl.searchParams.get("address");

  if (
    !address ||
    address.length < 32 ||
    address.length > 44
  ) {

    return respond({
      error: "INVALID_WALLET_ADDRESS",
    }, 400);

  }

  let owner: PublicKey;

  try {

    owner = new PublicKey(address);

    if (owner.toBase58() !== address) {
      throw new Error("Invalid address");
    }

  } catch {

    return respond({
      error: "INVALID_WALLET_ADDRESS",
    }, 400);

  }

  try {

    const rpc = new Connection(
      config.rpc,
      "finalized"
    );

    if (
      await rpc.getGenesisHash() !==
      config.genesisHash
    ) {

      throw new Error("Invalid network");

    }

    const usdcMint =
      new PublicKey(config.assets.USDC.mint);

    const usdtMint =
      new PublicKey(config.assets.USDT.mint);

    const [
      sol,
      tokenAccounts,
      mintAccounts,
    ] = await Promise.all([

      rpc.getBalanceAndContext(
        owner,
        "finalized"
      ),

      rpc.getTokenAccountsByOwner(
        owner,
        { programId: TOKEN_PROGRAM },
        "finalized"
      ),

      rpc.getMultipleAccountsInfo(
        [usdcMint, usdtMint],
        "finalized"
      ),

    ]);

    for (const mint of mintAccounts) {

      if (
        !mint ||
        !mint.owner.equals(TOKEN_PROGRAM) ||
        mint.data.length !== 82 ||
        mint.data[44] !== 6 ||
        mint.data[45] !== 1
      ) {

        throw new Error("Invalid token mint");

      }

    }

    if (
      !Number.isSafeInteger(sol.value) ||
      sol.value < 0
    ) {

      throw new Error("Invalid SOL balance");

    }

    let usdc = BigInt(0);
    let usdt = BigInt(0);

    for (const entry of tokenAccounts.value) {

      const account = entry.account;
      const data = account.data;

      if (
        !account.owner.equals(TOKEN_PROGRAM) ||
        data.length !== 165
      ) {
        continue;
      }

      const mint = new PublicKey(
        data.subarray(0, 32)
      );

      const tokenOwner = new PublicKey(
        data.subarray(32, 64)
      );

      if (!tokenOwner.equals(owner)) {
        continue;
      }

      if (data[108] !== 1 && data[108] !== 2) {
        continue;
      }

      const amount =
        data.readBigUInt64LE(64);

      if (mint.equals(usdcMint)) {

        usdc += amount;

      } else if (mint.equals(usdtMint)) {

        usdt += amount;

      }

    }

    return respond({

      network: "devnet",

      genesisVerified: true,

      address: owner.toBase58(),

      checkedAt: new Date().toISOString(),

      slots: {
        sol: sol.context.slot,
        tokens: tokenAccounts.context.slot,
      },

      balances: {

        SOL: {
          amount: String(sol.value),
          decimals: 9,
          symbol: "SOL",
        },

        USDC: {
          amount: usdc.toString(),
          decimals: 6,
          symbol: "USDC",
          mint: usdcMint.toBase58(),
        },

        USDT: {
          amount: usdt.toString(),
          decimals: 6,
          symbol: "USDT Test",
          mint: usdtMint.toBase58(),
          officialIssuer: false,
        },

      },

      testOnly: true,

      monetaryOperationsEnabled: false,

      mode: "READ_ONLY",

    });

  } catch {

    return respond({
      network: "devnet",
      error: "BALANCES_UNAVAILABLE",
      monetaryOperationsEnabled: false,
    }, 503);

  }

}
