import dayjs from "dayjs";
import { Checker, CheckerOutput, FlushSpan } from "./types";
import * as vscode from "vscode";
import {
  GAP_SLACK_MS,
  monoToMs,
  readFlushState,
  reconcileSpan,
  writeFlushState,
} from "./flushState";
import { minutesToString } from "./ui/parseForUI";

export type LiveEstimate = {
  focusedSeconds: number;
  working: boolean;
  since: number;
};

interface Readable<T> {
  get(): T;
}
const isReadable = <T>(x: unknown): x is Readable<T> =>
  typeof x === "object" &&
  x !== null &&
  "get" in x &&
  typeof x.get === "function";
const get = <T>(x: T | Readable<T>) => (isReadable(x) ? x.get() : x);
interface Disposable {
  dispose(): void;
}
const isDisposable = (x: unknown): x is Disposable =>
  typeof x === "object" &&
  x !== null &&
  "dispose" in x &&
  typeof x.dispose === "function";
const dispose = (x: unknown): void => {
  if (isDisposable(x)) x.dispose();
};

/** ![](https://upload.wikimedia.org/wikipedia/commons/thumb/4/45/Kitchen_timer.jpg/120px-Kitchen_timer.jpg) */
export class Timer {
  private interval: number | Readable<number>;
  private lastIntervalValue: number;
  private readonly repeating: boolean;
  private callback: () => void;

  private timerId: number = -1;
  public ticking = false;

  constructor({
    interval,
    repeating,
    callback,
  }: {
    interval: number;
    callback: () => void;
    repeating?: boolean;
  }) {
    this.interval = interval;
    this.lastIntervalValue = get(this.interval);
    this.callback = callback;
    this.repeating = repeating ?? false;
  }

  private setTimer(f: () => void): number {
    if (this.repeating) {
      return +setInterval(f, get(this.interval));
    } else {
      return +setTimeout(f, get(this.interval));
    }
  }

  private clearTimer(id: number): void {
    if (this.repeating) {
      clearInterval(id);
    } else {
      clearTimeout(id);
    }
  }

  start() {
    this.ticking = true;

    this.clearTimer(this.timerId);
    this.timerId = this.setTimer(() => {
      this.ticking = false;
      this.callback();
    });
  }

  stop() {
    this.ticking = false;
    this.clearTimer(this.timerId);
  }

  dispose() {
    this.stop();
    this.callback = () => {};
    this.start = () => {
      throw new Error("Calling a timer that has been disposed of.");
    };
    dispose(this.interval);
  }
}

export type Clock = {
  wall(): number;
  mono(): bigint;
};

const systemClock: Clock = {
  wall: () => Date.now(),
  mono: () => process.hrtime.bigint(),
};

/** Repeating timer that flushes what happened during the last span to the
 * database along with a timestamp and which workspace this is running in */
export class RepeatingSaver {
  timer?: Timer;
  checkers: Checker[] = [];
  insertToDB?: (row: Promise<CheckerOutput>[]) => Promise<unknown>;
  insertToDBSync?: (row: CheckerOutput[]) => unknown;
  interval?: number;
  statePath?: string;
  getFocused?: () => boolean;
  getWorkspace?: () => string | undefined;

  readonly #clock: Clock;
  readonly #sessionId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2)}`;
  readonly #liveListeners = new Set<() => void>();
  #previousFlushWall?: number;
  #previousFlushMono?: bigint;
  #activated = false;
  #disposed = false;

  constructor({ clock }: { clock?: Clock } = {}) {
    this.#clock = clock ?? systemClock;
  }

  onLiveEstimateChange(listener: () => void): { dispose(): void } {
    this.#liveListeners.add(listener);
    return {
      dispose: () => {
        this.#liveListeners.delete(listener);
      },
    };
  }

  notifyLiveEstimate(): void {
    for (const listener of [...this.#liveListeners]) listener();
  }

  /** Display-only estimate of the unflushed tail, split at the local midnight so
   * it never covers flushed rows from today. The length comes from the smaller
   * of the wall and monotonic deltas, so sleep does not inflate it. */
  liveEstimate(nowWall: number = Date.now()): LiveEstimate | undefined {
    const start = this.#previousFlushWall;
    const startMono = this.#previousFlushMono;
    if (start === undefined || startMono === undefined) return undefined;

    const since = Math.max(start, dayjs(nowWall).startOf("day").valueOf());
    const wallElapsed = nowWall - start;
    const monoElapsed = monoToMs(this.#clock.mono() - startMono);
    const awake = Math.max(0, Math.min(wallElapsed, monoElapsed));
    const end = since + Math.max(0, awake - (since - start));
    const span = { start: since, end };
    const outputs = this.checkers.flatMap((checker) =>
      checker.estimate === undefined ? [] : checker.estimate(span)
    );

    let focusedSeconds = 0;
    let working = false;
    for (const output of outputs) {
      if (output.key === "focused_seconds") {
        focusedSeconds = output.value;
      } else if (output.key === "working") {
        working = output.value;
      }
    }

    return { focusedSeconds, working, since };
  }

  /** Sets the baseline for measured intervals, reconciling the unflushed tail
   * of a previous session when the clocks say the machine stayed awake. */
  async activate(
    nowWall: number = this.#clock.wall(),
    nowMono: bigint = this.#clock.mono(),
    hostStart: number = nowWall - Math.round(process.uptime() * 1000)
  ): Promise<void> {
    if (this.#activated) return;
    this.#activated = true;

    const stored =
      this.statePath === undefined ? undefined : readFlushState(this.statePath);
    if (stored !== undefined && stored.sessionId !== this.#sessionId) {
      const span = reconcileSpan(stored, nowWall, nowMono, hostStart);
      if (span !== undefined) {
        await this.#backfill(span, stored.focused);
      }
    }

    this.#previousFlushWall = nowWall;
    this.#previousFlushMono = nowMono;
    this.#writeState(nowWall, nowMono);
  }

  async #backfill(span: FlushSpan, focused: boolean): Promise<void> {
    const insertToDB = this.insertToDB;
    if (insertToDB === undefined) return;
    const length = span.end - span.start;
    const row: CheckerOutput[] = [
      { key: "timestamp", value: dayjs(span.end) },
      { key: "interval_minutes", value: length / 1000 / 60 },
      { key: "working", value: false },
      { key: "window_focused", value: focused },
      { key: "focused_seconds", value: focused ? length / 1000 : 0 },
      { key: "workspace", value: this.getWorkspace?.() },
    ];
    try {
      await insertToDB(row.map((entry) => Promise.resolve(entry)));
    } catch (error) {
      console.error(
        "Timey Wimey: failed to reconcile the previous session",
        error,
        row
      );
    }
  }

  #writeState(wall: number, mono: bigint): void {
    if (this.statePath === undefined) return;
    try {
      writeFlushState(this.statePath, {
        lastFlushWall: wall,
        lastFlushMono: monoToMs(mono),
        writeInterval: this.interval ?? 0,
        focused: this.getFocused?.() ?? false,
        sessionId: this.#sessionId,
      });
    } catch (error) {
      console.error("Timey Wimey: failed to save the flush state", error);
    }
  }

  #takeSpan():
    | { span: FlushSpan; minutes: number; billable: boolean }
    | undefined {
    const start = this.#previousFlushWall;
    const startMono = this.#previousFlushMono;
    if (start === undefined) return undefined;
    const end = this.#clock.wall();
    const mono = this.#clock.mono();
    this.#previousFlushWall = end;
    this.#previousFlushMono = mono;
    this.#writeState(end, mono);

    const elapsed = end - start;
    if (elapsed <= 0) return undefined;
    const elapsedMono =
      startMono === undefined ? elapsed : monoToMs(mono - startMono);
    return {
      span: { start, end },
      minutes: elapsed / 1000 / 60,
      billable: Math.max(elapsed, elapsedMono) <= this.#gapLimit(),
    };
  }

  #gapLimit(): number {
    return (this.interval ?? 0) + GAP_SLACK_MS;
  }

  /** Flushes the measured span and writes its row to the database */
  async flush(): Promise<void> {
    const measured = this.#takeSpan();
    if (measured === undefined) return;
    const results = this.checkers.map((checker) => checker(measured.span));
    if (!measured.billable) return;
    const insertToDB = this.insertToDB;
    if (insertToDB === undefined) return;
    const outputs = (await Promise.all(results)).flat();
    const row: Promise<CheckerOutput>[] = [
      Promise.resolve({ key: "interval_minutes", value: measured.minutes }),
      ...outputs.map((output) => Promise.resolve(output)),
    ];
    await insertToDB(row);
  }

  /** Synchronous variant of flush for deactivation, where no async VS Code API
   * or promise can be awaited before the process exits */
  flushSync(): void {
    const measured = this.#takeSpan();
    if (measured === undefined) return;
    const results = this.checkers.map((checker) => checker(measured.span));
    if (!measured.billable) return;
    const insertToDBSync = this.insertToDBSync;
    if (insertToDBSync === undefined) return;
    const outputs: CheckerOutput[] = [];
    for (const result of results) {
      if (Array.isArray(result)) outputs.push(...result);
      else if (!(result instanceof Promise)) outputs.push(result);
    }
    try {
      insertToDBSync([
        { key: "interval_minutes", value: measured.minutes },
        ...outputs,
      ]);
    } catch (error) {
      console.error(
        "Timey Wimey: failed to write the final row to the database",
        error
      );
    }
  }

  stopTimer() {
    this.timer?.dispose();
    this.timer = undefined;
  }
  startTimer():
    | "started"
    | { missing: "insertToDB" | "interval" | "checkers" } {
    const interval = this.interval;
    if (this.insertToDB === undefined) {
      return { missing: "insertToDB" };
    }
    if (interval === undefined) {
      return { missing: "interval" };
    }
    if (this.checkers.length === 0) {
      return { missing: "checkers" };
    }

    this.stopTimer();

    this.timer = new Timer({
      interval,
      repeating: true,
      callback: async () => {
        try {
          await this.flush();
        } catch (error) {
          console.error(
            "Timey Wimey: failed to write a row to the database",
            error
          );
        }
      },
    });
    this.timer.start();
    return "started";
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.stopTimer();
    this.flushSync();
  }
}

export function liveTotalLabel(
  flushedMinutes: number,
  estimate: LiveEstimate | undefined
): string {
  const liveMinutes =
    estimate === undefined ? 0 : estimate.focusedSeconds / 60;
  return minutesToString(flushedMinutes + liveMinutes);
}

export class StatusBarUpdater {
  interval = 1 * 1000 * 60;
  timer?: Timer;
  statusBarItem?: vscode.StatusBarItem;
  getTodaysFlushedMinutes?: () => Promise<number>;
  getLiveEstimate?: () => LiveEstimate | undefined;

  #flushedMinutes = 0;

  constructor() {}

  refreshLabel(): void {
    const statusBarItem = this.statusBarItem;
    if (statusBarItem === undefined) return;
    const text = liveTotalLabel(this.#flushedMinutes, this.getLiveEstimate?.());
    if (statusBarItem.text !== text) {
      statusBarItem.text = text;
    }
  }

  async startTimer(): Promise<
    | "started"
    | { missing: "statusBarItem" | "interval" | "getTodaysFlushedMinutes" }
  > {
    if (this.statusBarItem === undefined) {
      return { missing: "statusBarItem" };
    }
    if (this.interval === undefined) {
      return { missing: "interval" };
    }
    if (this.getTodaysFlushedMinutes === undefined) {
      return { missing: "getTodaysFlushedMinutes" };
    }

    const getTodaysFlushedMinutes = this.getTodaysFlushedMinutes;
    const updateFromDB = async () => {
      this.#flushedMinutes = await getTodaysFlushedMinutes();
      this.refreshLabel();
    };

    this.timer = new Timer({
      interval: this.interval,
      repeating: true,
      callback: updateFromDB,
    });
    this.timer.start();
    updateFromDB();
    return "started";
  }

  dispose() {
    this.timer?.dispose();
  }
}
