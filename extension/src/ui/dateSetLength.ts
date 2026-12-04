import type { DBRowSelect } from "../db/schema";

type SweepEvent = {
  time: number;
  delta: number;
};

/// Returns the total non-overlapping length of a set of interval windows in minutes.
export function dateSetLength(rows: DBRowSelect[]): number {
  const events: SweepEvent[] = [];

  for (const row of rows) {
    const stop = row.date.getTime() / 1000;
    const start = stop - row.interval_minutes * 60;
    events.push({ time: start, delta: 1 }, { time: stop, delta: -1 });
  }

  events.sort((a, b) => a.time - b.time || a.delta - b.delta);

  let count = 0;
  let totalSeconds = 0;
  for (let i = 0; i < events.length; i++) {
    if (i > 0 && count > 0) {
      totalSeconds += events[i].time - events[i - 1].time;
    }
    count += events[i].delta;
  }

  return totalSeconds / 60;
}
