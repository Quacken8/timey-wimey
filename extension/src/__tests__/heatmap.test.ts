import dayjs from "dayjs";
import type { DBRowSelect } from "../db/schema";
import { buildHeatmapDays, heatmapGrid } from "../ui/heatmapGrid";
import type { HeatmapDay, HeatmapGrid } from "../ui/heatmapGrid";

const december = dayjs("2026-12-04");

function day(
  dayKey: string,
  perWorkspace: Record<string, number>
): HeatmapDay {
  return {
    dayKey,
    totalMinutes: Object.values(perWorkspace).reduce(
      (sum, minutes) => sum + minutes,
      0
    ),
    perWorkspace,
  };
}

function dayKey(dayNumber: number): string {
  return `2026-12-${String(dayNumber).padStart(2, "0")}`;
}

function chars(grid: HeatmapGrid): string[] {
  return grid.lines.map((line) =>
    line.map((cell) => cell.char).join("")
  );
}

function cell(grid: HeatmapGrid, dayNumber: number) {
  // 1 Dec 2026 is a Tuesday, so the first Monday column is empty.
  const index = 1 + dayNumber - 1;
  const row = index % 7;
  const column = Math.floor(index / 7);
  return grid.lines[row][2 + column * 2];
}

function row(
  date: Date,
  minutes: number,
  workspace: string | null,
  working = true,
  focused = true
): DBRowSelect {
  return {
    id: 0,
    date,
    interval_minutes: minutes,
    working,
    window_focused: focused,
    focused_seconds: focused ? minutes * 60 : 0,
    workspace,
    current_file: null,
    last_commit_hash: null,
    branch: null,
    tag: null,
  };
}

describe("buildHeatmapDays", () => {
  it("groups the month into local days with per-workspace minutes", () => {
    const days = buildHeatmapDays(
      [
        row(new Date("2026-12-01T10:00:00"), 5, "/work/alpha"),
        row(new Date("2026-12-01T10:05:00"), 10, "/work/alpha", true, false),
        row(new Date("2026-12-01T10:10:00"), 7, "/work/beta", false, true),
        row(new Date("2026-12-01T10:15:00"), 99, "/work/alpha", false, false),
        row(new Date("2026-11-30T10:00:00"), 3, "/work/alpha"),
        row(new Date("2026-12-02T10:00:00"), 2, null),
      ],
      december
    );

    expect(days).toEqual([
      {
        dayKey: "2026-12-01",
        totalMinutes: 22,
        perWorkspace: { "/work/alpha": 15, "/work/beta": 7 },
      },
      {
        dayKey: "2026-12-02",
        totalMinutes: 2,
        perWorkspace: { "no workspace": 2 },
      },
    ]);
  });
});

describe("heatmapGrid", () => {
  it("lays December 2026 out Monday first and labels the month", () => {
    const grid = heatmapGrid([], december);

    expect(grid.monthLabel).toBe("December 2026");
    expect(grid.lines).toHaveLength(7);
    expect(grid.lines.map((line) => line[0].char)).toEqual([
      "M",
      "T",
      "W",
      "T",
      "F",
      "S",
      "S",
    ]);
    expect(chars(grid)[0]).toBe("M   · · · ·");
    expect(chars(grid)[1]).toBe("T · · · · ·");
  });

  it("puts a day in the right cell and scales density over the month max", () => {
    // 1st = 1 min, 2nd = 15, 3rd = 16, 4th = 30, 5th = 45, 6th = 60 (max).
    const grid = heatmapGrid(
      [1, 15, 16, 30, 45, 60].map((minutes, index) =>
        day(dayKey(index + 1), { alpha: minutes })
      ),
      december
    );

    expect(chars(grid)[1]).toBe("T ░ · · · ·");
    expect(chars(grid)[2]).toBe("W ░ · · · ·");
    expect(chars(grid)[3]).toBe("T ▒ · · · ·");
    expect(chars(grid)[4]).toBe("F ▒ · · ·");
    expect(chars(grid)[5]).toBe("S ▓ · · ·");
    expect(chars(grid)[6]).toBe("S █ · · ·");
  });

  it("assigns the palette to the top three workspaces in rank order", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 100 }),
        day(dayKey(2), { beta: 60 }),
        day(dayKey(3), { gamma: 30 }),
        day(dayKey(4), { delta: 20 }),
      ],
      december
    );

    expect(grid.top).toEqual([
      { workspace: "alpha", color: "red", minutes: 100 },
      { workspace: "beta", color: "yellow", minutes: 60 },
      { workspace: "gamma", color: "purple", minutes: 30 },
    ]);
    expect(cell(grid, 1).color).toBe("red");
    expect(cell(grid, 2).color).toBe("yellow");
    expect(cell(grid, 3).color).toBe("purple");
    expect(cell(grid, 4).color).toBe("neutral");
  });

  it("keeps density characters independent of the cell color", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 40 }),
        day(dayKey(2), { beta: 30 }),
        day(dayKey(3), { gamma: 20 }),
        day(dayKey(4), { delta: 10 }),
      ],
      december
    );

    expect(cell(grid, 1)).toEqual({ char: "█", color: "red" });
    expect(cell(grid, 2)).toEqual({ char: "▓", color: "yellow" });
    expect(cell(grid, 3)).toEqual({ char: "▒", color: "purple" });
    expect(cell(grid, 4)).toEqual({ char: "░", color: "neutral" });
  });

  it("colors a day when its dominant workspace leads by exactly 1.3x", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 13, beta: 10 }),
        day(dayKey(2), { alpha: 100 }),
        day(dayKey(3), { beta: 100 }),
      ],
      december
    );

    expect(grid.top.map((entry) => entry.workspace)).toEqual([
      "alpha",
      "beta",
    ]);
    expect(cell(grid, 1).color).toBe("red");
  });

  it("leaves a day neutral when the lead is below 1.3x", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 12.9, beta: 10 }),
        day(dayKey(2), { alpha: 100 }),
        day(dayKey(3), { beta: 100 }),
      ],
      december
    );

    expect(cell(grid, 1).color).toBe("neutral");
    expect(grid.neutralMinutes).toBe(22.9);
  });

  it("leaves a day neutral when the dominant workspace is outside the top three", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 300 }),
        day(dayKey(2), { beta: 200 }),
        day(dayKey(3), { gamma: 150 }),
        day(dayKey(4), { delta: 100, alpha: 1 }),
      ],
      december
    );

    expect(grid.top.map((entry) => entry.workspace)).toEqual([
      "alpha",
      "beta",
      "gamma",
    ]);
    expect(cell(grid, 4).color).toBe("neutral");
  });

  it("leaves a tied day neutral", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 50 }),
        day(dayKey(2), { beta: 50 }),
        day(dayKey(3), { alpha: 10, beta: 10 }),
      ],
      december
    );

    expect(cell(grid, 3).color).toBe("neutral");
  });

  it("keeps days without tracked time uncolored", () => {
    const grid = heatmapGrid([day(dayKey(1), { alpha: 30 })], december);

    expect(cell(grid, 1)).toEqual({ char: "█", color: "red" });
    expect(cell(grid, 2)).toEqual({ char: "·", color: "none" });
  });

  it("builds the legend from the top three and the mixed total", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 100 }),
        day(dayKey(2), { beta: 60 }),
        day(dayKey(3), { gamma: 30 }),
        day(dayKey(4), { delta: 20 }),
      ],
      december
    );

    expect(grid.legend).toEqual([
      { workspace: "alpha", color: "red", minutes: 100 },
      { workspace: "beta", color: "yellow", minutes: 60 },
      { workspace: "gamma", color: "purple", minutes: 30 },
      { workspace: null, color: "neutral", minutes: 20 },
    ]);
  });

  it("omits the neutral legend row when every day is colored", () => {
    const grid = heatmapGrid(
      [
        day(dayKey(1), { alpha: 10 }),
        day(dayKey(2), { beta: 5 }),
      ],
      december
    );

    expect(grid.legend).toEqual([
      { workspace: "alpha", color: "red", minutes: 10 },
      { workspace: "beta", color: "yellow", minutes: 5 },
    ]);
    expect(grid.neutralMinutes).toBe(0);
  });

  it("colors a single workspace day with the first palette color", () => {
    const grid = heatmapGrid([day(dayKey(1), { alpha: 5 })], december);

    expect(grid.top).toEqual([
      { workspace: "alpha", color: "red", minutes: 5 },
    ]);
    expect(cell(grid, 1).color).toBe("red");
    expect(grid.legend).toEqual([
      { workspace: "alpha", color: "red", minutes: 5 },
    ]);
  });

  it("has no legend and no colors when the month has no tracked time", () => {
    const grid = heatmapGrid([], december);

    expect(grid.top).toEqual([]);
    expect(grid.legend).toEqual([]);
    expect(grid.neutralMinutes).toBe(0);
    for (const line of grid.lines) {
      for (const item of line) {
        expect(item.color).toBe("none");
      }
    }
  });
});
