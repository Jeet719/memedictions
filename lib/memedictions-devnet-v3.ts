import { PublicKey } from "@solana/web3.js";

export const MEMEDICTIONS_DEVNET = {
  network: "devnet",

  rpc: "https://api.devnet.solana.com",

  genesisHash:
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",

  market: {
    symbol: "DOGE/USD",

    feedId:
      "dcef50dd0a4cd2dcc17e45df1676dcb336a11a61c69df7a0299b0150c672d25c",

    roundSeconds: 300,
    bettingSeconds: 240,
    lockedSeconds: 60,
  },

  programs: {
    PYTH:
      "DE7zZXCuy1ZepDEwgnDDV3V7nSp3ye9P79C3YH2QaPu6",

    SOL:
      "Hw92yT9HWGx1yS6tiXDTgsGoaewYxAwVKg1ERVaasqfi",

    USDC:
      "5hEmEoAWTvv8pEZoLi1F1sfQpshvygJEvPHTUqmzBekW",

    USDT:
      "Ehc2XBFvH9AUudTGmEy4KnJLCkmCooNW6nggFMurmngc",
  },

  assets: {
    SOL: {
      symbol: "SOL",
      decimals: 9,
      mint: null,
      testOnly: true,
    },

    USDC: {
      symbol: "USDC",
      decimals: 6,
      mint:
        "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      testOnly: true,
    },

    USDT: {
      symbol: "USDT Test",
      decimals: 6,
      mint:
        "61EfYZ4X5MjkSRhqzs4RoNwFNJu71gEf1qWSVrEQpuK3",
      testOnly: true,
      officialIssuer: false,
    },
  },

  safety: {
    monetaryOperationsEnabled: false,
    liveOracleValidated: false,
    mainnetEnabled: false,
  },
} as const;

export type MonetaryAsset =
  keyof typeof MEMEDICTIONS_DEVNET.assets;

export function programAddress(
  asset: keyof typeof MEMEDICTIONS_DEVNET.programs
): PublicKey {
  return new PublicKey(
    MEMEDICTIONS_DEVNET.programs[asset]
  );
}

export function mintAddress(
  asset: MonetaryAsset
): PublicKey | null {
  const mint = MEMEDICTIONS_DEVNET.assets[asset].mint;

  return mint ? new PublicKey(mint) : null;
}
