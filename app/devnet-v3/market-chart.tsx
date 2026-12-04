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

  const latest = ordered[ordered.length - 1];

  if (!latest) return [];

  const cutoff =
    Math.floor(latest.timestamp / 15) * 15
    - 39 * 15;

  for (const sample of ordered) {

    if (sample.timestamp < cutoff) continue;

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
    220 - (
      (price - bottom) /
      (top - bottom)
    ) * 200;

  const slots = last
    ? Math.max(
        20,
        Math.round(
          (last.timestamp - candles[0].timestamp) / 15
        ) + 1
      )
    : 20;

  const firstBucket = last
    ? last.timestamp - (slots - 1) * 15
    : 0;

  const slot = 640 / slots;

  const xFor = (timestamp: number) =>
    12 + (
      (timestamp - firstBucket) / 15 + 0.5
    ) * slot;

  const axisSlots = [
    0,
    Math.floor((slots - 1) / 3),
    Math.floor((slots - 1) * 2 / 3),
    slots - 1,
  ];

  const forming = !!last &&
    live.fresh &&
    live.clock >= last.timestamp &&
    live.clock < last.timestamp + 15;

  const ageLabel = Number.isFinite(live.age)
    ? `${Math.max(0, live.age)}s old`
    : "Age unavailable";

  return (
    <div
      className={styles.chartPanel}
      aria-label={`${market} price chart`}
    >

      <div className={styles.chartHeader}>

        <div>
          <small>
            {market} · 15s OBSERVED CANDLES
          </small>

          <strong>
            {last && live.fresh
              ? formatPrice(market, last.close)
              : "—"}
          </strong>
        </div>

        <span className={styles.oracleBadge}>
          {live.fresh
            ? live.source === "PYTH_ONCHAIN"
              ? `Pyth On-chain · Display only · ${ageLabel}`
              : `Pyth Hermes · Display only · ${ageLabel}`
            : hasData
              ? "Historical samples · Not live"
              : live.status === "CONNECTING"
                ? "Connecting to oracle"
                : "Oracle unavailable"}
        </span>

      </div>

      <div className={styles.chartCanvas}>

        <svg
          viewBox="0 0 760 280"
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
                    x="666"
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

          {candles.map((candle) => {

            const x = xFor(candle.timestamp);

            const current =
              forming &&
              candle.timestamp === last.timestamp;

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
                  stroke={current ? "#e2e8f0" : color}
                  strokeWidth={current ? 1 : 0}
                />

                <title>
                  {new Date(
                    candle.timestamp * 1000
                  ).toISOString()}
                  {" | O: " + formatPrice(market,candle.open)}
                  {" | H: " + formatPrice(market,candle.high)}
                  {" | L: " + formatPrice(market,candle.low)}
                  {" | C: " + formatPrice(market,candle.close)}
                  {current ? " | Forming bucket" : ""}
                </title>
              </g>
            );
          })}

          {hasData && axisSlots.map((index,i) => {

            const timestamp =
              firstBucket + index * 15;

            return (
              <g key={timestamp}>
                <line
                  x1={xFor(timestamp)}
                  x2={xFor(timestamp)}
                  y1="224"
                  y2="230"
                  stroke="#64748b"
                />

                <text
                  x={xFor(timestamp)}
                  y="246"
                  textAnchor={
                    i === 0 ? "start"
                    : i === axisSlots.length - 1
                      ? "end"
                      : "middle"
                  }
                  fontSize="11"
                  fill="#aeb6cc"
                >
                  {new Date(timestamp * 1000)
                    .toISOString().slice(11,19)}
                </text>
              </g>
            );

          })}

          {last && live.fresh && (
            <g>
              <line
                x1="12"
                x2="652"
                y1={y(last.close)}
                y2={y(last.close)}
                stroke="#38d9b0"
                strokeWidth="1"
                strokeDasharray="5 4"
              />

              <rect
                x="654"
                y={y(last.close) - 9}
                width="104"
                height="18"
                rx="3"
                fill="#087d63"
              />

              <text
                x="706"
                y={y(last.close) + 4}
                textAnchor="middle"
                fontSize="11"
                fontWeight="bold"
                fill="#ffffff"
              >
                {formatPrice(market,last.close)}
              </text>
            </g>
          )}

          {hasData && (
            <text
              x="332"
              y="268"
              textAnchor="middle"
              fontSize="11"
              fill="#94a3b8"
            >
              UTC · 15s buckets · Observed samples
            </text>
          )}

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
        {forming && "Outlined candle: forming bucket. "}
        Candles use observed samples, not a complete
        exchange trade history. Empty time intervals
        are not filled with simulated prices.
        History is retained in this page session only.
        Source changes reset the displayed series.
        Round duration is configured, not an
        active countdown. Settlement requires
        verified on-chain oracle data.
      </p>

    </div>
  );
}
