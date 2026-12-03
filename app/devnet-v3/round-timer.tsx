"use client";

import type {
  RoundMarket,
} from "./round-timing";

import {
  roundDiscoveryMessage,
  type RoundDiscoveryView,
} from "./use-round-discovery";

export default function RoundTimer({
  market,
  view,
}: {
  market: RoundMarket;
  view: RoundDiscoveryView;
}) {

  const message = roundDiscoveryMessage(view);

  return (
    <section
      aria-label={`${market} round timer`}
      data-round-timer="v3"
      data-round-state={view.state}
      style={{
        border: "1px solid rgba(148,163,184,.2)",
        borderRadius: 14,
        background: "rgba(15,23,42,.75)",
        padding: 18,
        marginBottom: 16,
        color: "#e2e8f0",
      }}
    >
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
      }}>
        <div>
          <div style={{
            fontSize: 11,
            letterSpacing: 2,
            color: "#94a3b8",
          }}>
            ROUND TIMER
          </div>

          <div style={{
            fontSize: 18,
            fontWeight: 700,
            marginTop: 5,
          }}>
            {market}
          </div>
        </div>

        <div style={{
          fontSize: 36,
          fontWeight: 800,
          fontVariantNumeric: "tabular-nums",
          color: "#cbd5e1",
        }}>
          --:--
        </div>
      </div>

      <div style={{
        display: "flex",
        height: 8,
        marginTop: 16,
        overflow: "hidden",
        borderRadius: 6,
      }}>
        <div style={{
          width: "80%",
          background: "#16634c",
        }}/>

        <div style={{
          width: "20%",
          background: "#92601f",
        }}/>
      </div>

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        fontSize: 11,
        marginTop: 8,
        gap: 8,
      }}>
        <span style={{color:"#6ee7b7"}}>
          240s · Predictions
        </span>

        <span style={{color:"#fcd34d"}}>
          60s · Lock
        </span>
      </div>

      <div
        role="status"
        style={{
          marginTop: 14,
          color: "#94a3b8",
          fontSize: 12,
        }}
      >
        {message}
      </div>

      <div style={{
        marginTop: 5,
        color: "#64748b",
        fontSize: 11,
      }}>
        {view.chainTime !== null
          ? "Solana clock observed · Automatic discovery"
          : "Awaiting chain clock"}

        {" · Monetary operations disabled"}
      </div>
    </section>
  );
}
