jest.mock(
  "vscode",
  () => ({ window: { showErrorMessage: jest.fn() } }),
  { virtual: true }
);

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dayjs from "dayjs";
import { liveTotalLabel, RepeatingSaver } from "../timer";
import {
  CLOCK_TOLERANCE_MS,
  readFlushState,
  writeFlushState,
} from "../flushState";
import type { Checker, CheckerOutput } from "../types";
import { focusedSecondsBetween } from "../focus";

const MINUTE = 60_000;
const INTERVAL = 15 * MINUTE;
const SLACK = 120_000;
const NANOS_PER_MS = 1_000_000n;
const START_MONO = 5_000n * NANOS_PER_MS;
const msToNano = (ms: number) => BigInt(ms) * NANOS_PER_MS;

const temporaryFolders: string[] = [];

afterAll(() => {
  for (const folder of temporaryFolders) {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

function temporaryFolder(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "timey-wimey-timer-"));
  temporaryFolders.push(folder);
  return folder;
}

function fakeClock(wall: number, mono: bigint) {
  let currentWall = wall;
  let currentMono = mono;
  return {
    wall: () => currentWall,
    mono: () => currentMono,
    advance(ms: number) {
      currentWall += ms;
      currentMono += msToNano(ms);
    },
    suspend(ms: number) {
      currentWall += ms;
    },
  };
}

function testCheckers(): RepeatingSaver["checkers"] {
  return [
    async (span) => ({ key: "timestamp", value: dayjs(span.end) }),
    async () => ({ key: "working", value: false }),
    async () => [
      { key: "focused_seconds", value: 0 },
      { key: "window_focused", value: true },
    ],
  ];
}

function makeSaver(options: {
  clock: ReturnType<typeof fakeClock>;
  statePath?: string;
}) {
  const rows: CheckerOutput[][] = [];
  const syncRows: CheckerOutput[][] = [];
  const saver = new RepeatingSaver({ clock: options.clock });
  saver.checkers = testCheckers();
  saver.interval = INTERVAL;
  saver.statePath = options.statePath;
  saver.insertToDB = async (row) => {
    rows.push(await Promise.all(row));
  };
  saver.insertToDBSync = (row) => {
    syncRows.push(row);
  };
  return { saver, rows, syncRows };
}

function numberValue(row: CheckerOutput[], key: CheckerOutput["key"]) {
  const entry = row.find((candidate) => candidate.key === key);
  const value = entry?.value;
  return typeof value === "number" ? value : undefined;
}

function focusEstimate(
  transitions: { t: number; focused: boolean }[],
  focusedAtStart: boolean
): Checker {
  const check: Checker = async () => [];
  check.estimate = (span) => [
    {
      key: "focused_seconds",
      value: focusedSecondsBetween(
        transitions,
        span.start,
        span.end,
        focusedAtStart
      ),
    },
  ];
  return check;
}

const BASE = 1_700_000_000_000;

test("writes the measured interval of the flushed span", async () => {
  const clock = fakeClock(1_700_000_000_000, START_MONO);
  const { saver, rows } = makeSaver({ clock });
  await saver.activate();
  clock.advance(INTERVAL + 3_000);
  await saver.flush();

  expect(rows).toHaveLength(1);
  expect(numberValue(rows[0], "interval_minutes")).toBeCloseTo(15.05, 5);
  const timestamp = rows[0].find((entry) => entry.key === "timestamp");
  expect(
    timestamp?.key === "timestamp"
      ? timestamp.value.unix()
      : undefined
  ).toBe(Math.floor((1_700_000_000_000 + INTERVAL + 3_000) / 1000));
});

test("bills a span of exactly interval plus slack and drops anything longer", async () => {
  const allowedClock = fakeClock(1_700_000_000_000, START_MONO);
  const allowed = makeSaver({ clock: allowedClock });
  await allowed.saver.activate();
  allowedClock.advance(INTERVAL + SLACK);
  await allowed.saver.flush();
  expect(allowed.rows).toHaveLength(1);
  expect(numberValue(allowed.rows[0], "interval_minutes")).toBeCloseTo(17, 5);

  const droppedClock = fakeClock(1_700_000_000_000, START_MONO);
  const dropped = makeSaver({ clock: droppedClock });
  await dropped.saver.activate();
  droppedClock.advance(INTERVAL + SLACK + 1);
  await dropped.saver.flush();
  expect(dropped.rows).toHaveLength(0);
});

test("a dropped gap starts the next span fresh", async () => {
  const clock = fakeClock(1_700_000_000_000, START_MONO);
  const { saver, rows } = makeSaver({ clock });
  await saver.activate();

  clock.advance(4 * 60 * MINUTE);
  await saver.flush();
  expect(rows).toHaveLength(0);

  clock.advance(1 * MINUTE);
  await saver.flush();
  expect(rows).toHaveLength(1);
  expect(numberValue(rows[0], "interval_minutes")).toBeCloseTo(1, 5);
});

test("deactivate flushes the final partial span synchronously", async () => {
  const folder = temporaryFolder();
  const statePath = path.join(folder, "state.json");
  const clock = fakeClock(1_700_000_000_000, START_MONO);
  const { saver, rows, syncRows } = makeSaver({ clock, statePath });
  await saver.activate();
  clock.advance(3 * MINUTE + 20_000);

  saver.dispose();
  saver.dispose();

  expect(rows).toHaveLength(0);
  expect(syncRows).toHaveLength(1);
  expect(numberValue(syncRows[0], "interval_minutes")).toBeCloseTo(
    3 + 20 / 60,
    5
  );
  expect(fs.existsSync(statePath)).toBe(true);
});

test("deactivate without an activated baseline writes nothing", () => {
  const clock = fakeClock(1_700_000_000_000, START_MONO);
  const { saver, syncRows } = makeSaver({ clock });
  saver.dispose();
  expect(syncRows).toHaveLength(0);
});

test("activate backfills the unflushed tail of a previous session", async () => {
  const folder = temporaryFolder();
  const statePath = path.join(folder, "state.json");
  const lastFlushWall = 1_700_000_000_000;
  const lastFlushMono = 5_000;
  writeFlushState(statePath, {
    lastFlushWall,
    lastFlushMono,
    writeInterval: INTERVAL,
    focused: true,
    sessionId: "previous-session",
  });

  const clock = fakeClock(
    lastFlushWall + 40_000,
    msToNano(lastFlushMono) + msToNano(40_000)
  );
  const { saver, rows, syncRows } = makeSaver({ clock, statePath });
  await saver.activate(lastFlushWall + 40_000, clock.mono(), lastFlushWall + 40_000);

  expect(syncRows).toHaveLength(0);
  expect(rows).toHaveLength(1);
  expect(numberValue(rows[0], "interval_minutes")).toBeCloseTo(40 / 60, 5);
  expect(numberValue(rows[0], "focused_seconds")).toBe(40);
  expect(rows[0].find((entry) => entry.key === "working")?.value).toBe(false);
  expect(rows[0].find((entry) => entry.key === "window_focused")?.value).toBe(
    true
  );
});

test("the backfill is clamped to the extension host start", async () => {
  const folder = temporaryFolder();
  const statePath = path.join(folder, "state.json");
  const lastFlushWall = 1_700_000_000_000;
  const lastFlushMono = 5_000;
  writeFlushState(statePath, {
    lastFlushWall,
    lastFlushMono,
    writeInterval: INTERVAL,
    focused: false,
    sessionId: "previous-session",
  });

  const now = lastFlushWall + 60_000;
  const clock = fakeClock(now, msToNano(lastFlushMono) + msToNano(60_000));
  const { saver, rows } = makeSaver({ clock, statePath });
  await saver.activate(now, clock.mono(), now - 10_000);

  expect(rows).toHaveLength(1);
  expect(numberValue(rows[0], "interval_minutes")).toBeCloseTo(50 / 60, 5);
  expect(numberValue(rows[0], "focused_seconds")).toBe(0);
});

test("activate does not reconcile when the machine was suspended", async () => {
  const folder = temporaryFolder();
  const statePath = path.join(folder, "state.json");
  const lastFlushWall = 1_700_000_000_000;
  const lastFlushMono = 5_000;
  writeFlushState(statePath, {
    lastFlushWall,
    lastFlushMono,
    writeInterval: INTERVAL,
    focused: true,
    sessionId: "previous-session",
  });

  const clock = fakeClock(
    lastFlushWall + 60_000,
    msToNano(lastFlushMono) + msToNano(10_000)
  );
  const { saver, rows } = makeSaver({ clock, statePath });
  await saver.activate(lastFlushWall + 60_000, clock.mono(), lastFlushWall + 60_000);

  expect(rows).toHaveLength(0);
});

test("activate does not reconcile a tail that is older than the gap limit", async () => {
  const folder = temporaryFolder();
  const statePath = path.join(folder, "state.json");
  const lastFlushWall = 1_700_000_000_000;
  const lastFlushMono = 5_000;
  writeFlushState(statePath, {
    lastFlushWall,
    lastFlushMono,
    writeInterval: INTERVAL,
    focused: true,
    sessionId: "previous-session",
  });

  const clock = fakeClock(
    lastFlushWall + INTERVAL + SLACK + 1,
    msToNano(lastFlushMono) + msToNano(INTERVAL + SLACK + 1)
  );
  const { saver, rows } = makeSaver({ clock, statePath });
  await saver.activate(
    lastFlushWall + INTERVAL + SLACK + 1,
    clock.mono(),
    lastFlushWall + INTERVAL + SLACK + 1
  );

  expect(rows).toHaveLength(0);
});

test("activate does not flush twice for the same instance", async () => {
  const folder = temporaryFolder();
  const statePath = path.join(folder, "state.json");
  const clock = fakeClock(1_700_000_000_000, START_MONO);
  const { saver, rows } = makeSaver({ clock, statePath });

  await saver.activate();
  await saver.activate();
  await saver.activate();

  expect(rows).toHaveLength(0);
});

describe("liveEstimate", () => {
  async function activatedFocusSaver(
    transitions: { t: number; focused: boolean }[],
    focusedAtStart = true,
    clock = fakeClock(BASE, START_MONO)
  ) {
    const made = makeSaver({ clock });
    await made.saver.activate();
    made.saver.checkers = [focusEstimate(transitions, focusedAtStart)];
    return { ...made, clock };
  }

  test("has no estimate before the saver is activated", () => {
    const clock = fakeClock(BASE, START_MONO);
    const { saver } = makeSaver({ clock });
    expect(saver.liveEstimate()).toBeUndefined();
  });

  test("estimates a constantly focused span", async () => {
    const { saver, clock } = await activatedFocusSaver([]);
    clock.advance(5 * MINUTE);

    expect(saver.liveEstimate(clock.wall())).toEqual({
      focusedSeconds: 300,
      working: false,
      since: Math.max(BASE, dayjs(BASE).startOf("day").valueOf()),
    });
  });

  test("counts only the focused part of a span with a blur", async () => {
    const { saver, clock } = await activatedFocusSaver([
      { t: BASE + 2 * MINUTE, focused: false },
    ]);
    clock.advance(5 * MINUTE);

    expect(saver.liveEstimate(clock.wall())?.focusedSeconds).toBe(120);
  });

  test("splits a span with several transitions", async () => {
    const { saver, clock } = await activatedFocusSaver([
      { t: BASE + 2 * MINUTE, focused: false },
      { t: BASE + 4 * MINUTE, focused: true },
      { t: BASE + 4 * MINUTE + 30_000, focused: false },
    ]);
    clock.advance(6 * MINUTE);

    expect(saver.liveEstimate(clock.wall())?.focusedSeconds).toBe(150);
  });

  test("clamps a span that started before midnight to today", async () => {
    const beforeMidnight = dayjs("2023-11-13T23:50:00").valueOf();
    const afterMidnight = dayjs("2023-11-14T00:10:00").valueOf();
    const clock = fakeClock(beforeMidnight, START_MONO);
    const { saver } = await activatedFocusSaver([], true, clock);
    clock.advance(afterMidnight - beforeMidnight);

    const estimate = saver.liveEstimate(afterMidnight);
    expect(estimate?.since).toBe(dayjs(afterMidnight).startOf("day").valueOf());
    expect(estimate?.focusedSeconds).toBe(600);
  });

  test("ignores wall time that passed while the machine slept", async () => {
    const { saver, clock } = await activatedFocusSaver([]);
    clock.suspend(10 * MINUTE);
    clock.advance(1 * MINUTE);

    expect(saver.liveEstimate(clock.wall())?.focusedSeconds).toBe(60);
  });
});

describe("nanosecond monotonic clock", () => {
  test("bills a normal five minute span", async () => {
    const clock = fakeClock(BASE, START_MONO);
    const { saver, rows } = makeSaver({ clock });
    await saver.activate();
    clock.advance(5 * MINUTE);
    await saver.flush();

    expect(rows).toHaveLength(1);
    expect(numberValue(rows[0], "interval_minutes")).toBeCloseTo(5, 5);
  });

  test("does not bill a span whose wall clock outran the monotonic clock", async () => {
    const clock = fakeClock(BASE, START_MONO);
    const { saver, rows } = makeSaver({ clock });
    await saver.activate();
    clock.suspend(2 * 60 * MINUTE);
    clock.advance(1 * MINUTE);
    await saver.flush();

    expect(rows).toHaveLength(0);
  });

  test("persists the monotonic clock in milliseconds", async () => {
    const folder = temporaryFolder();
    const statePath = path.join(folder, "state.json");
    const clock = fakeClock(BASE, START_MONO);
    const { saver } = makeSaver({ clock, statePath });
    await saver.activate();

    expect(readFlushState(statePath)?.lastFlushMono).toBeCloseTo(5_000, 3);
  });

  test("reconciles clocks that agree within the tolerance", async () => {
    const folder = temporaryFolder();
    const statePath = path.join(folder, "state.json");
    const lastFlushWall = BASE;
    const lastFlushMono = 5_000;
    writeFlushState(statePath, {
      lastFlushWall,
      lastFlushMono,
      writeInterval: INTERVAL,
      focused: true,
      sessionId: "previous-session",
    });

    const nowWall = lastFlushWall + 60_000;
    const clock = fakeClock(
      nowWall,
      msToNano(lastFlushMono) + msToNano(60_000 - CLOCK_TOLERANCE_MS)
    );
    const { saver, rows } = makeSaver({ clock, statePath });
    await saver.activate(nowWall, clock.mono(), nowWall);

    expect(rows).toHaveLength(1);
    expect(numberValue(rows[0], "interval_minutes")).toBeCloseTo(1, 5);
  });

  test("rejects clocks that diverge beyond the tolerance", async () => {
    const folder = temporaryFolder();
    const statePath = path.join(folder, "state.json");
    const lastFlushWall = BASE;
    const lastFlushMono = 5_000;
    writeFlushState(statePath, {
      lastFlushWall,
      lastFlushMono,
      writeInterval: INTERVAL,
      focused: true,
      sessionId: "previous-session",
    });

    const nowWall = lastFlushWall + 60_000;
    const clock = fakeClock(
      nowWall,
      msToNano(lastFlushMono) + msToNano(60_000 - CLOCK_TOLERANCE_MS - 1)
    );
    const { saver, rows } = makeSaver({ clock, statePath });
    await saver.activate(nowWall, clock.mono(), nowWall);

    expect(rows).toHaveLength(0);
  });

  test("does not reconcile a state file written in nanoseconds", async () => {
    const folder = temporaryFolder();
    const statePath = path.join(folder, "state.json");
    const lastFlushWall = BASE;
    writeFlushState(statePath, {
      lastFlushWall,
      lastFlushMono: Number(START_MONO),
      writeInterval: INTERVAL,
      focused: true,
      sessionId: "previous-session",
    });

    const nowWall = lastFlushWall + 60_000;
    const clock = fakeClock(nowWall, START_MONO + msToNano(60_000));
    const { saver, rows } = makeSaver({ clock, statePath });
    await saver.activate(nowWall, clock.mono(), nowWall);

    expect(rows).toHaveLength(0);
  });

  test("clamps the live estimate to the monotonic clock across a sleep", async () => {
    const clock = fakeClock(BASE, START_MONO);
    const { saver } = makeSaver({ clock });
    await saver.activate();
    saver.checkers = [focusEstimate([], true)];
    clock.suspend(10 * MINUTE);
    clock.advance(1 * MINUTE);

    expect(saver.liveEstimate(clock.wall())?.focusedSeconds).toBe(60);
  });
});

test("the live label adds the estimate to the flushed minutes", () => {
  expect(liveTotalLabel(60, undefined)).toBe("1h 0m");
  expect(
    liveTotalLabel(60, { focusedSeconds: 180, working: true, since: 0 })
  ).toBe("1h 3m");
});
