"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import { PublicKey } from "@solana/web3.js";

import {
  MEMEDICTIONS_DEVNET as config,
} from "../../lib/memedictions-devnet-v3";

type WalletKind = "Phantom" | "Solflare";

type Account = {
  address: string;
  chains: readonly string[];
};

type StandardWallet = {
  name: string;
  chains: readonly string[];
  accounts: readonly Account[];
  features: Record<string, any>;
};

type Provider = {
  address: () => string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
};

type Balance = {
  amount: string;
  decimals: number;
  symbol: string;
  mint?: string;
  officialIssuer?: boolean;
};

type BalanceResult = {
  network: string;
  genesisVerified: boolean;
  address: string;
  checkedAt: string;
  testOnly: boolean;
  monetaryOperationsEnabled: boolean;
  mode: string;
  balances: {
    SOL: Balance;
    USDC: Balance;
    USDT: Balance;
  };
};

function validAddress(value: string): string {

  const key = new PublicKey(value);

  if (key.toBase58() !== value) {
    throw new Error("Invalid wallet address.");
  }

  return value;
}

function findProvider(
  kind: WalletKind
): Provider | null {

  const discovered: StandardWallet[] = [];

  window.dispatchEvent(
    new CustomEvent("wallet-standard:app-ready", {
      detail: {
        register: (...wallets: StandardWallet[]) => {
          discovered.push(...wallets);
          return () => {};
        },
      },
    })
  );

  const wallet = discovered.find(
    item =>
      item.name === kind &&
      item.chains.includes("solana:devnet") &&
      typeof item.features["standard:connect"]?.connect === "function" &&
      typeof item.features["standard:disconnect"]?.disconnect === "function"
  );

  if (wallet) {

    let selected: string | null = null;

    return {

      address() {

        const account = wallet.accounts.find(
          item =>
            item.address === selected &&
            item.chains.includes("solana:devnet")
        );

        return account?.address ?? null;
      },

      async connect() {

        const result =
          await wallet.features["standard:connect"].connect();

        const account = result.accounts.find(
          (item: Account) =>
            item.chains.includes("solana:devnet")
        );

        if (!account) {
          throw new Error(
            "No compatible Devnet account found."
          );
        }

        selected = validAddress(account.address);
      },

      async disconnect() {

        selected = null;

        await wallet.features["standard:disconnect"].disconnect();
      },

    };
  }

  const browser = window as any;

  const injected =
    kind === "Phantom"
      ? browser.phantom?.solana
      : browser.solflare;

  if (
    !injected ||
    typeof injected.connect !== "function" ||
    typeof injected.disconnect !== "function" ||
    (kind === "Phantom" && !injected.isPhantom) ||
    (kind === "Solflare" && !injected.isSolflare)
  ) {
    return null;
  }

  return {

    address() {

      return injected.publicKey?.toBase58() ?? null;

    },

    async connect() {

      await injected.connect();

      const address =
        injected.publicKey?.toBase58();

      if (!address) {
        throw new Error(
          "Wallet did not expose an account."
        );
      }

      validAddress(address);
    },

    async disconnect() {

      await injected.disconnect();

    },

  };
}

function formatBalance(balance: Balance): string {

  if (!/^\d+$/.test(balance.amount)) {
    throw new Error("Invalid balance.");
  }

  const amount = BigInt(balance.amount);

  const divisor =
    BigInt(10) ** BigInt(balance.decimals);

  const whole = amount / divisor;

  const fraction = (amount % divisor)
    .toString()
    .padStart(balance.decimals, "0")
    .replace(/0+$/, "");

  return fraction
    ? `${whole}.${fraction}`
    : whole.toString();
}

export type WalletSnapshot = {
  address: string;
  kind: WalletKind;
  loading: boolean;
  verified: boolean;
  checkedAt: string | null;
  amounts: {
    SOL: string;
    USDC: string;
    USDT: string;
  } | null;
};

type WalletPanelProps = {
  onSnapshot?: (snapshot: WalletSnapshot) => void;
};

export default function WalletPanel({
  onSnapshot,
}: WalletPanelProps) {

  const [kind, setKind] =
    useState<WalletKind>("Phantom");

  const [address, setAddress] =
    useState("");

  const [balances, setBalances] =
    useState<BalanceResult | null>(null);

  const [busy, setBusy] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const session = useRef<{
    provider: Provider;
    address: string;
  } | null>(null);

  const epoch = useRef(0);

  const sequence = useRef(0);

  const operation = useRef(false);

  const pending =
    useRef<AbortController | null>(null);

  const mounted = useRef(true);

  function clearSession() {

    epoch.current++;
    sequence.current++;

    pending.current?.abort();
    pending.current = null;

    session.current = null;

    setAddress("");
    setBalances(null);
    setLoading(false);
  }

  useEffect(() => {

    mounted.current = true;

    const timer = window.setInterval(() => {

      const active = session.current;

      if (
        active &&
        active.provider.address() !== active.address
      ) {

        clearSession();

        setError(
          "Wallet account changed. Please reconnect."
        );

      }

    }, 500);

    return () => {

      mounted.current = false;

      window.clearInterval(timer);

      epoch.current++;
      sequence.current++;

      pending.current?.abort();
      pending.current = null;

      session.current = null;
    };

  }, []);

  useEffect(() => {

    if (!onSnapshot) return;

    const active = session.current;

    const connected =
      !!address &&
      active !== null &&
      active.address === address &&
      active.provider.address() === address;

    const checkedAtMs =
      balances ? Date.parse(balances.checkedAt) : NaN;

    const observationAge =
      Date.now() - checkedAtMs;

    const verified =
      connected &&
      balances !== null &&
      balances.address === address &&
      Number.isFinite(observationAge) &&
      observationAge >= 0 &&
      observationAge <= 30000;

    const amounts =
      verified && balances
        ? {
            SOL: formatBalance(
              balances.balances.SOL
            ),
            USDC: formatBalance(
              balances.balances.USDC
            ),
            USDT: formatBalance(
              balances.balances.USDT
            ),
          }
        : null;

    onSnapshot({
      address: connected ? address : "",
      kind,
      // Snapshot loading means no verified observation
      // is available, not merely that a refresh is running.
      loading: connected && loading && !verified,
      verified,
      checkedAt:
        verified && balances
          ? balances.checkedAt
          : null,
      amounts,
    });

  }, [
    address,
    kind,
    loading,
    balances,
    onSnapshot,
  ]);

  async function refreshBalances() {

    const active = session.current;

    if (!active) return;

    if (
      active.provider.address() !== active.address
    ) {

      clearSession();

      setError(
        "Wallet account changed. Please reconnect."
      );

      return;
    }

    if (!mounted.current || pending.current) {
      return;
    }

    const currentEpoch = epoch.current;
    const requestId = ++sequence.current;

    const controller = new AbortController();

    pending.current = controller;

    const requestTimeout = window.setTimeout(
      () => controller.abort(),
      25000
    );

    // Keep the previous observation during a refresh.
    // Session invalidation and failed requests still clear it.
    setLoading(true);
    setError("");

    const ownsRequest = () =>
      mounted.current &&
      epoch.current === currentEpoch &&
      sequence.current === requestId &&
      session.current === active &&
      pending.current === controller;

    const current = () =>
      ownsRequest() &&
      active.provider.address() === active.address &&
      !controller.signal.aborted;

    try {

      const response = await fetch(
        "/api/devnet-v3/balances?address=" +
        encodeURIComponent(active.address),
        {
          cache: "no-store",
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error("Balance request failed.");
      }

      const data =
        await response.json() as BalanceResult;

      if (
        data.network !== "devnet" ||
        data.genesisVerified !== true ||
        data.address !== active.address ||
        data.testOnly !== true ||
        data.mode !== "READ_ONLY" ||
        data.monetaryOperationsEnabled !== false ||
        data.balances.SOL.decimals !== 9 ||
        data.balances.USDC.decimals !== 6 ||
        data.balances.USDT.decimals !== 6 ||
        data.balances.USDC.mint !== config.assets.USDC.mint ||
        data.balances.USDT.mint !== config.assets.USDT.mint ||
        data.balances.USDT.officialIssuer !== false
      ) {

        throw new Error(
          "Unexpected balance response."
        );

      }

      for (const asset of ["SOL", "USDC", "USDT"] as const) {

        formatBalance(data.balances[asset]);

      }

      if (current()) {
        setBalances(data);
      }

    } catch {

      if (ownsRequest()) {
        setBalances(null);

        setError(
          controller.signal.aborted
            ? "Balance request timed out. Retrying automatically."
            : "Unable to retrieve verified Devnet balances."
        );

      }

    } finally {

      window.clearTimeout(requestTimeout);

      const owned = ownsRequest();

      if (pending.current === controller) {
        pending.current = null;
      }

      if (owned) {
        setLoading(false);
      }

    }
  }

  // Read-only automatic balance refresh.
  const BALANCE_AUTO_REFRESH_MS = 15000;

  const refreshCallback = useRef(refreshBalances);

  useEffect(() => {

    refreshCallback.current = refreshBalances;

  });

  useEffect(() => {

    let stopped = false;

    function refreshAutomatically() {

      if (
        stopped ||
        !mounted.current ||
        document.visibilityState !== "visible" ||
        operation.current ||
        pending.current
      ) {
        return;
      }

      if (!session.current) return;

      void refreshCallback.current();

    }

    const timer = window.setInterval(
      refreshAutomatically,
      BALANCE_AUTO_REFRESH_MS
    );

    function handleVisibility() {

      if (
        document.visibilityState === "visible"
      ) {
        refreshAutomatically();
      }

    }

    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    return () => {

      stopped = true;

      window.clearInterval(timer);

      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );

    };

  }, []);

  async function connectWallet() {

    if (operation.current) return;

    operation.current = true;

    setBusy(true);
    setError("");

    const currentEpoch = ++epoch.current;

    try {

      const provider = findProvider(kind);

      if (!provider) {
        throw new Error(
          kind + " is not available in this browser."
        );
      }

      await provider.connect();

      if (
        !mounted.current ||
        epoch.current !== currentEpoch
      ) {
        return;
      }

      const value = provider.address();

      if (!value) {
        throw new Error(
          "No connected wallet account."
        );
      }

      validAddress(value);

      session.current = {
        provider,
        address: value,
      };

      setAddress(value);

      await refreshBalances();

    } catch (error) {

      if (
        mounted.current &&
        epoch.current === currentEpoch
      ) {

        clearSession();

        setError(
          error instanceof Error
            ? error.message
            : "Wallet connection failed."
        );

      }

    } finally {

      operation.current = false;

      if (mounted.current) {
        setBusy(false);
      }

    }
  }

  async function disconnectWallet() {

    if (operation.current) return;

    operation.current = true;

    setBusy(true);

    const active = session.current;

    clearSession();

    try {

      await active?.provider.disconnect();

      if (mounted.current) {
        setError("");
      }

    } catch {

      if (mounted.current) {
        setError(
          "Local session cleared. Wallet disconnect failed."
        );
      }

    } finally {

      operation.current = false;

      if (mounted.current) {
        setBusy(false);
      }

    }
  }

  return (

    <section className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">

      <h2 className="text-lg font-semibold">
        Devnet wallet
      </h2>

      <p className="mt-2 text-sm text-slate-400">
        Connect your wallet to inspect test balances.
        No signatures or transactions are requested.
      </p>

      {!address ? (

        <div className="mt-5 flex flex-wrap gap-3">

          <select
            aria-label="Select wallet"
            value={kind}
            disabled={busy}
            onChange={event =>
              setKind(event.target.value as WalletKind)
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
          >

            <option value="Phantom">
              Phantom
            </option>

            <option value="Solflare">
              Solflare
            </option>

          </select>

          <button
            type="button"
            disabled={busy}
            onClick={connectWallet}
            className="rounded-lg bg-violet-700 px-5 py-3 font-semibold disabled:opacity-50"
          >
            {busy ? "Connecting..." : "Connect wallet"}
          </button>

        </div>

      ) : (

        <div className="mt-5">

          <p className="font-semibold text-emerald-400">
            {kind} connected
          </p>

          <p className="mt-2 break-all font-mono text-xs text-slate-400">
            {address}
          </p>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">

            {(["SOL", "USDC", "USDT"] as const).map(asset => (

              <div
                key={asset}
                className="rounded-xl bg-slate-950 p-4"
              >

                <p
                  className="text-sm text-slate-400"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                  }}
                >
                  <img
                    src={`/tokens/${asset.toLowerCase()}.png`}
                    alt=""
                    width={30}
                    height={30}
                    style={{
                      width: "30px",
                      height: "30px",
                      objectFit: "contain",
                      flexShrink: 0,
                    }}
                  />
                  <span>
                    {asset === "USDT" ? "USDT" : config.assets[asset].symbol}
                  </span>
                </p>

                <p className="mt-2 break-all text-xl font-bold">

                  {loading
                    ? "Checking..."
                    : balances
                      ? formatBalance(
                          balances.balances[asset]
                        )
                      : "Unavailable"}

                </p>

              </div>

            ))}

          </div>

          <p className="mt-3 text-xs text-slate-500">
            Total Devnet balances. May include frozen tokens.
            Not a spendable-balance guarantee. USDT is an experimental Devnet token, not issued by Tether.
          </p>

          {balances && (

            <p className="mt-2 text-xs text-slate-500">
              Verified at {balances.checkedAt}
            </p>

          )}

          <div className="mt-5 flex flex-wrap gap-3">

            <button
              type="button"
              disabled={busy || loading}
              onClick={refreshBalances}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-50"
            >
              Refresh balances
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={disconnectWallet}
              className="rounded-lg border border-red-900 px-4 py-2 text-sm text-red-300 disabled:opacity-50"
            >
              Disconnect
            </button>

          </div>

        </div>

      )}

      {error && (

        <p role="alert" className="mt-4 text-sm text-amber-300">
          {error}
        </p>

      )}

    </section>

  );
}
