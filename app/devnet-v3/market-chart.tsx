"use client";

import styles from "./devnet-v3.module.css";
import { useMarketData } from "./use-market-data";

export type Market = "DOGE/USD" | "SOL/USD";

export type PriceSample = {
  market: Market;
  timestamp: number;
  price: number;
  source?: "PYTH_HERMES" | "PYTH_ONCHAIN";
};

type Candle = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

export function buildCandles(
  market: Market,
  samples: readonly PriceSample[]
): Candle[] {

  const ordered = samples
    .filter(sample =>
      sample.market === market &&
      Number.isSafeInteger(sample.timestamp) &&
      sample.timestamp > 0 &&
      Number.isFinite(sample.price) &&
      sample.price > 0
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  const candles = new Map<number, Candle>();

  for (const sample of ordered) {

    // Fifteen-second buckets.
    const time =
      Math.floor(sample.timestamp / 15) * 15;

    const current = candles.get(time);

    if (current) {
      current.high = Math.max(
        current.high, sample.price
      );

      current.low = Math.min(
        current.low, sample.price
      );

      current.close = sample.price;
    } else {
      candles.set(time, {
        timestamp: time,
        open: sample.price,
        high: sample.price,
        low: sample.price,
        close: sample.price,
      });
    }
  }

  return [...candles.values()].slice(-40);
}

function formatPrice(
  market: Market,
  price: number
) {
  return "$" + price.toFixed(
    market === "DOGE/USD" ? 6 : 2
  );
}

type Props = {
  market: Market;
};

export default function MarketChart({
  market,
}: Props) {

  const live = useMarketData(market);

  const candles = buildCandles(
    market, live.samples
  );

  const last = candles[candles.length - 1];

  const hasData = candles.length > 0;

  const low = hasData
    ? Math.min(...candles.map(c => c.low))
    : 0;

  const high = hasData
    ? Math.max(...candles.map(c => c.high))
    : 1;

  const padding = Math.max(
    (high - low) * 0.08,
    high * 0.0001,
    Number.EPSILON
  );

  const bottom = low - padding;
  const top = high + padding;

  const y = (price: number) =>
    225 - (
      (price - bottom) /
      (top - bottom)
    ) * 205;

  const slot = 640 / Math.max(
    candles.length, 20
  );

  return (
    <div
      className={styles.chartPanel}
      aria-label={`${market} price chart`}
    >

      <div className={styles.chartHeader}>

        <div>
          <small>{market} · PRICE CHART</small>

          <strong>
            {last && live.fresh
              ? formatPrice(market, last.close)
              : "—"}
          </strong>
        </div>

        <span className={styles.oracleBadge}>
          {live.fresh
            ? live.source === "PYTH_ONCHAIN"
              ? `Pyth On-chain · ${Math.max(0,live.age)}s old`
              : "Pyth Hermes · Display only"
            : live.status === "CONNECTING"
              ? "Connecting to oracle"
              : hasData
                ? "Historical samples · Not live"
                : "Oracle unavailable"}
        </span>

      </div>

      <div className={styles.chartCanvas}>

        <svg
          viewBox="0 0 760 260"
          role="img"
          aria-label={
            hasData
              ? `${market} observed price candles`
              : "Price data not available"
          }
        >

          {[20, 70, 120, 170, 220].map(
            (line, index) => (
              <g key={line}>
                <line
                  x1="12"
                  x2="660"
                  y1={line}
                  y2={line}
                  stroke="#30374a"
                  strokeDasharray="4 5"
                />

                {hasData && (
                  <text
                    x="672"
                    y={line + 4}
                    fontSize="11"
                    fill="#aeb6cc"
                  >
                    {formatPrice(
                      market,
                      top -
                        (top - bottom) *
                        index / 4
                    )}
                  </text>
                )}
              </g>
            )
          )}

          {candles.map((candle, index) => {

            const x =
              18 + index * slot + slot / 2;

            const color =
              candle.close >= candle.open
                ? "#00dfa0"
                : "#ff526e";

            const bodyTop = Math.min(
              y(candle.open),
              y(candle.close)
            );

            const bodyHeight = Math.max(
              Math.abs(
                y(candle.open) -
                y(candle.close)
              ),
              1.5
            );

            return (
              <g key={candle.timestamp}>
                <line
                  x1={x}
                  x2={x}
                  y1={y(candle.high)}
                  y2={y(candle.low)}
                  stroke={color}
                  strokeWidth="1.5"
                />

                <rect
                  x={x - slot * 0.3}
                  y={bodyTop}
                  width={slot * 0.6}
                  height={bodyHeight}
                  rx="1"
                  fill={color}
                />
              </g>
            );
          })}

        </svg>

        {!hasData && (
          <div className={styles.chartEmpty}>
            <strong>
              Waiting for {market} price data
            </strong>

            <small>
              {live.status === "CONNECTING"
                ? "Connecting to Pyth price service."
                : "Pyth price access unavailable."}
              {" No simulated prices are displayed."}
            </small>
          </div>
        )}

      </div>

      <div className={styles.chartMetrics}>

        <div>
          <small>ROUND OPEN</small>
          <strong>—</strong>
        </div>

        <div>
          <small>ROUND CLOSE</small>
          <strong>—</strong>
        </div>

        <div>
          <small>ROUND DURATION</small>
          <strong>05:00</strong>
        </div>

        <div>
          <small>ORACLE</small>
          <strong>Pyth Network</strong>
        </div>

      </div>

      <p className={styles.chartNotice}>
        {hasData && !live.fresh && (
          <>
            Historical samples only.
            Current price unavailable.
            {" "}
          </>
        )}
        {last && (
          <>
            Last observed update:{" "}
            {new Date(
              live.samples[
                live.samples.length - 1
              ].timestamp * 1000
            ).toISOString()}.
            {" "}
          </>
        )}
        {live.source === "PYTH_ONCHAIN" && (
          <>
            Pyth Devnet on-chain fallback.
            Updates may be delayed or intermittent.
            No one-second cadence is guaranteed.
            Display only; not authorized for settlement.
            {" "}
          </>
        )}
        Candles use observed samples, not a complete
        exchange trade history.
        Round duration is configured, not an
        active countdown. Settlement requires
        verified on-chain oracle data.
      </p>

    </div>
  );
}
