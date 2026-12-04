import type { DBRowSelect } from "../db/schema";
import { dateSetLength } from "../ui/dateSetLength";

let nextId = 1;

const BASE = 1_700_000_000;

type Interval = {
  start: number;
  stop: number;
};

function rowFromInterval(
  start: number,
  stop: number,
  workspace: string | null = null
): DBRowSelect {
  return {
    id: nextId++,
    date: new Date(stop * 1000),
    interval_minutes: (stop - start) / 60,
    working: true,
    window_focused: true,
    focused_seconds: (stop - start),
    workspace,
    current_file: null,
    last_commit_hash: null,
    branch: null,
    tag: null,
  };
}

function rowsFromIntervals(intervals: Interval[]): DBRowSelect[] {
  return intervals.map((interval) =>
    rowFromInterval(interval.start, interval.stop)
  );
}

function naiveUnionMinutes(intervals: Interval[]): number {
  const times = [
    ...new Set(intervals.flatMap((interval) => [interval.start, interval.stop])),
  ].sort((a, b) => a - b);

  let seconds = 0;
  for (let i = 0; i + 1 < times.length; i++) {
    const from = times[i];
    const to = times[i + 1];
    const middle = (from + to) / 2;
    const covered = intervals.some(
      (interval) => interval.start <= middle && middle < interval.stop
    );
    if (covered) seconds += to - from;
  }

  return seconds / 60;
}

describe("dateSetLength", () => {
  it("returns 0 for empty input", () => {
    expect(dateSetLength([])).toBe(0);
  });

  it("returns the length of a single row", () => {
    expect(
      dateSetLength(rowsFromIntervals([{ start: BASE, stop: BASE + 300 }]))
    ).toBe(5);
  });

  it("returns the length of one window for two identical rows", () => {
    const rows = rowsFromIntervals([
      { start: BASE, stop: BASE + 300 },
      { start: BASE, stop: BASE + 300 },
    ]);

    expect(dateSetLength(rows)).toBe(5);
  });

  it("returns the outer length for nested windows", () => {
    const rows = rowsFromIntervals([
      { start: BASE, stop: BASE + 600 },
      { start: BASE + 60, stop: BASE + 120 },
      { start: BASE + 200, stop: BASE + 300 },
    ]);

    expect(dateSetLength(rows)).toBe(10);
  });

  it("sums disjoint windows", () => {
    const rows = rowsFromIntervals([
      { start: BASE, stop: BASE + 60 },
      { start: BASE + 600, stop: BASE + 900 },
      { start: BASE + 1200, stop: BASE + 1260 },
    ]);

    expect(dateSetLength(rows)).toBe(7);
  });

  it("sums touching windows without double-counting the boundary", () => {
    const rows = rowsFromIntervals([
      { start: BASE, stop: BASE + 300 },
      { start: BASE + 300, stop: BASE + 600 },
      { start: BASE + 600, stop: BASE + 900 },
    ]);

    expect(dateSetLength(rows)).toBe(15);
  });

  it("returns the union length for overlapping windows", () => {
    const rows = rowsFromIntervals([
      { start: BASE, stop: BASE + 300 },
      { start: BASE + 120, stop: BASE + 480 },
      { start: BASE + 240, stop: BASE + 600 },
    ]);

    expect(dateSetLength(rows)).toBe(10);
  });

  it("sums fractional-minute intervals exactly enough for display", () => {
    const rows = rowsFromIntervals([
      { start: BASE, stop: BASE + 30 },
      { start: BASE + 30, stop: BASE + 60 },
    ]);

    expect(dateSetLength(rows)).toBeCloseTo(1, 10);
  });

  it("handles overlapping windows across different workspaces", () => {
    const rows = [
      rowFromInterval(BASE, BASE + 300, "workspace-a"),
      rowFromInterval(BASE + 120, BASE + 600, "workspace-b"),
      rowFromInterval(BASE + 540, BASE + 900, null),
    ];

    expect(dateSetLength(rows)).toBe(15);
  });

  it("handles many rows sharing the same timestamps", () => {
    const rows = [
      ...rowsFromIntervals(
        Array.from({ length: 50 }, () => ({ start: BASE, stop: BASE + 600 }))
      ),
      ...rowsFromIntervals(
        Array.from({ length: 25 }, () => ({
          start: BASE + 300,
          stop: BASE + 600,
        }))
      ),
      ...rowsFromIntervals(
        Array.from({ length: 25 }, () => ({
          start: BASE + 600,
          stop: BASE + 900,
        }))
      ),
    ];

    expect(dateSetLength(rows)).toBe(15);
  });

  it("matches a naive union reference on random inputs", () => {
    let seed = 0x5eed1234;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const randomInt = (max: number) => Math.floor(random() * (max + 1));

    for (let caseIndex = 0; caseIndex < 200; caseIndex++) {
      const intervals: Interval[] = [];
      const rowCount = randomInt(8);
      for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
        const stop = randomInt(20) / 2;
        const length = randomInt(20) / 2;
        intervals.push({ start: stop - length, stop });
      }

      const rows = rowsFromIntervals(intervals);
      expect(dateSetLength(rows)).toBeCloseTo(naiveUnionMinutes(intervals), 10);
    }
  });
});
