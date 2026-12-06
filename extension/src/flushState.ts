import { readFileSync, renameSync, writeFileSync } from "node:fs";

export const GAP_SLACK_MS = 120_000;
export const CLOCK_TOLERANCE_MS = 2_000;

export type FlushState = {
  lastFlushWall: number;
  /** Monotonic clock reading in milliseconds. */
  lastFlushMono: number;
  writeInterval: number;
  focused: boolean;
  sessionId: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Milliseconds in a monotonic clock reading or delta measured in nanoseconds. */
export const monoToMs = (nanoseconds: bigint): number =>
  Number(nanoseconds) / 1e6;

export function readFlushState(path: string): FlushState | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  const { lastFlushWall, lastFlushMono, writeInterval, focused, sessionId } =
    parsed;
  if (
    typeof lastFlushWall !== "number" ||
    !Number.isFinite(lastFlushWall) ||
    typeof lastFlushMono !== "number" ||
    !Number.isFinite(lastFlushMono) ||
    typeof writeInterval !== "number" ||
    !Number.isFinite(writeInterval) ||
    typeof focused !== "boolean" ||
    typeof sessionId !== "string"
  ) {
    return undefined;
  }
  return {
    lastFlushWall,
    lastFlushMono,
    writeInterval,
    focused,
    sessionId,
  };
}

export function writeFlushState(path: string, state: FlushState): void {
  const temporaryPath = `${path}.tmp`;
  writeFileSync(temporaryPath, JSON.stringify(state));
  renameSync(temporaryPath, path);
}

/** Span of the unflushed tail left behind by a previous session, or undefined
 * when it cannot be billed without guessing (too old, or wall and monotonic
 * clocks disagree, which means the machine was suspended or rebooted). */
export function reconcileSpan(
  state: FlushState,
  nowWall: number,
  nowMono: bigint,
  hostStart: number
): { start: number; end: number } | undefined {
  const elapsedWall = nowWall - state.lastFlushWall;
  if (elapsedWall <= 0) return undefined;
  if (elapsedWall > state.writeInterval + GAP_SLACK_MS) return undefined;
  const elapsedMono = monoToMs(nowMono) - state.lastFlushMono;
  if (Math.abs(elapsedWall - elapsedMono) > CLOCK_TOLERANCE_MS) {
    return undefined;
  }
  const end = Math.min(nowWall, hostStart);
  if (end <= state.lastFlushWall) return undefined;
  return { start: state.lastFlushWall, end };
}
