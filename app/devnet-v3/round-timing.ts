export type RoundMarket =
  "DOGE/USD" | "SOL/USD";

export type RoundTiming = {
  market: RoundMarket;
  start: number;
  bettingClose: number;
  close: number;
};

export function evaluateRoundTiming(
  market: RoundMarket,
  round: RoundTiming | null,
  chainNow: number | null
) {

  const unavailable = {
    phase: "UNAVAILABLE",
    remainingSeconds: null,
    elapsedSeconds: null,
    progressPercent: null,
    predictionWindowOpen: false,
    monetaryOperationsEnabled: false,
  };

  if (
    (market !== "DOGE/USD" &&
     market !== "SOL/USD") ||
    !round ||
    round.market !== market ||
    chainNow === null ||
    !Number.isSafeInteger(chainNow) ||
    chainNow <= 0 ||
    !Number.isSafeInteger(round.start) ||
    !Number.isSafeInteger(round.bettingClose) ||
    !Number.isSafeInteger(round.close) ||
    round.start <= 0 ||
    round.bettingClose - round.start !== 240 ||
    round.close - round.start !== 300
  ) {
    return unavailable;
  }

  if (chainNow < round.start) {
    return {
      ...unavailable,
      phase: "SCHEDULED",
      remainingSeconds: round.start - chainNow,
      elapsedSeconds: 0,
      progressPercent: 0,
    };
  }

  const elapsed = Math.min(
    300, chainNow - round.start
  );

  const open = chainNow < round.bettingClose;

  return {
    phase:
      chainNow >= round.close
        ? "AWAITING_RESOLUTION"
        : open
          ? "OPEN"
          : "LOCKED",
    remainingSeconds:
      Math.max(0, round.close - chainNow),
    elapsedSeconds: elapsed,
    progressPercent: elapsed / 300 * 100,
    predictionWindowOpen: open,
    monetaryOperationsEnabled: false,
  };
}
