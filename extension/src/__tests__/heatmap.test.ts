import dayjs from "dayjs";
import type { DBRowSelect } from "../db/schema";
import {
  buildHeatmapDays,
  heatmapGrid,
  heatmapMonths,
} from "../ui/heatmapGrid";
import type { HeatmapDay, HeatmapGrid } from "../ui/heatmapGrid";

const december = dayjs("2026-12-04");
const prefix = "2026-07  ".length;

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

function chars(grid: HeatmapGrid): string[] {
  return grid.lines.map((line) => line.map((cell) => cell.char).join(""));
}

function cell(grid: HeatmapGrid, monthIndex: number, dayNumber: number) {
  return grid.lines[monthIndex][prefix + dayNumber - 1];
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

describe("heatmapMonths", () => {
  it("returns six months oldest first ending with the anchor month", () => {
    expect(
      heatmapMonths(december).map((month) => month.format("YYYY-MM"))
    ).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
  });

  it("crosses the year boundary", () => {
    expect(
      heatmapMonths(dayjs("2026-02-10")).map((month) =>
        month.format("YYYY-MM")
      )
    ).toEqual([
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
  });
});

describe("buildHeatmapDays", () => {
  it("groups the span into local days with per-workspace minutes", () => {
    const days = buildHeatmapDays(
      [
        row(new Date("2026-12-01T10:00:00"), 5, "/work/alpha"),
        row(new Date("2026-12-01T10:05:00"), 10, "/work/alpha", true, false),
        row(new Date("2026-12-01T10:10:00"), 7, "/work/beta", false, true),
        row(new Date("2026-12-01T10:15:00"), 99, "/work/alpha", false, false),
        row(new Date("2026-11-30T10:00:00"), 3, "/work/alpha"),
        row(new Date("2026-07-01T10:00:00"), 4, "/work/beta"),
        row(new Date("2026-06-30T10:00:00"), 8, "/work/beta"),
        row(new Date("2026-12-02T10:00:00"), 2, null),
      ],
      heatmapMonths(december)
    );

    expect(days).toEqual([
      {
        dayKey: "2026-07-01",
        totalMinutes: 4,
        perWorkspace: { "/work/beta": 4 },
      },
      {
        dayKey: "2026-11-30",
        totalMinutes: 3,
        perWorkspace: { "/work/alpha": 3 },
      },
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
  it("lays the span out as one row per month with 31 day columns", () => {
    const grid = heatmapGrid([], heatmapMonths(december));

    expect(grid.spanLabel).toBe("Jul – Dec 2026");
    expect(grid.lines).toHaveLength(6);
    expect(
      grid.lines.map((line) =>
        line
          .slice(0, 7)
          .map((cell) => cell.char)
          .join("")
      )
    ).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(chars(grid)[0]).toBe(`2026-07  ${"·".repeat(31)}`);
    expect(chars(grid)[2]).toBe(`2026-09  ${"·".repeat(30)} `);
    expect(chars(grid)[5]).toBe(`2026-12  ${"·".repeat(31)}`);
  });

  it("labels a span that crosses the year boundary", () => {
    const grid = heatmapGrid([], heatmapMonths(dayjs("2026-02-10")));

    expect(grid.spanLabel).toBe("Sep 2025 – Feb 2026");
  });

  it("renders non-existent days as blank spaces", () => {
    const grid = heatmapGrid([], heatmapMonths(dayjs("2026-02-10")));

    expect(chars(grid)[5]).toBe(`2026-02  ${"·".repeat(28)}   `);
    expect(cell(grid, 5, 28)).toEqual({ char: "·", color: "none" });
    expect(cell(grid, 5, 29)).toEqual({ char: " ", color: "none" });
    expect(cell(grid, 5, 31)).toEqual({ char: " ", color: "none" });
  });

  it("scales density by the busiest day of each month", () => {
    const grid = heatmapGrid(
      [
        day("2026-10-01", { alpha: 60 }),
        day("2026-10-02", { alpha: 15 }),
        day("2026-11-01", { alpha: 6 }),
        day("2026-11-02", { alpha: 3 }),
      ],
      [dayjs("2026-10-01"), dayjs("2026-11-01")]
    );

    expect(cell(grid, 0, 1)).toEqual({ char: "█", color: "red" });
    expect(cell(grid, 0, 2)).toEqual({ char: "░", color: "red" });
    expect(cell(grid, 1, 1)).toEqual({ char: "█", color: "red" });
    expect(cell(grid, 1, 2)).toEqual({ char: "▒", color: "red" });
  });

  it("ranks the top three workspaces across the whole span", () => {
    const grid = heatmapGrid(
      [
        day("2026-08-01", { alpha: 100 }),
        day("2026-08-02", { beta: 1 }),
        day("2026-09-01", { gamma: 50 }),
        day("2026-09-02", { delta: 40 }),
      ],
      [dayjs("2026-08-01"), dayjs("2026-09-01")]
    );

    expect(grid.top).toEqual([
      { workspace: "alpha", color: "red", minutes: 100 },
      { workspace: "gamma", color: "yellow", minutes: 50 },
      { workspace: "delta", color: "purple", minutes: 40 },
    ]);
    expect(cell(grid, 0, 1).color).toBe("red");
    expect(cell(grid, 1, 1).color).toBe("yellow");
    expect(cell(grid, 1, 2).color).toBe("purple");
  });

  it("colors a day when its dominant workspace leads by exactly 1.3x", () => {
    const grid = heatmapGrid(
      [
        day("2026-12-01", { alpha: 13, beta: 10 }),
        day("2026-12-02", { alpha: 100 }),
        day("2026-12-03", { beta: 100 }),
      ],
      heatmapMonths(december)
    );

    expect(grid.top.map((entry) => entry.workspace)).toEqual([
      "alpha",
      "beta",
    ]);
    expect(cell(grid, 5, 1).color).toBe("red");
  });

  it("leaves a day neutral when the lead is below 1.3x", () => {
    const grid = heatmapGrid(
      [
        day("2026-12-01", { alpha: 12.9, beta: 10 }),
        day("2026-12-02", { alpha: 100 }),
        day("2026-12-03", { beta: 100 }),
      ],
      heatmapMonths(december)
    );

    expect(cell(grid, 5, 1).color).toBe("neutral");
    expect(grid.neutralMinutes).toBe(22.9);
  });

  it("leaves a day neutral when the dominant workspace is outside the top three", () => {
    const grid = heatmapGrid(
      [
        day("2026-12-01", { alpha: 300 }),
        day("2026-12-02", { beta: 200 }),
        day("2026-12-03", { gamma: 150 }),
        day("2026-12-04", { delta: 100, alpha: 1 }),
      ],
      heatmapMonths(december)
    );

    expect(grid.top.map((entry) => entry.workspace)).toEqual([
      "alpha",
      "beta",
      "gamma",
    ]);
    expect(cell(grid, 5, 4).color).toBe("neutral");
  });

  it("leaves a tied day neutral", () => {
    const grid = heatmapGrid(
      [
        day("2026-12-01", { alpha: 50 }),
        day("2026-12-02", { beta: 50 }),
        day("2026-12-03", { alpha: 10, beta: 10 }),
      ],
      heatmapMonths(december)
    );

    expect(cell(grid, 5, 3).color).toBe("neutral");
  });

  it("keeps days without tracked time uncolored", () => {
    const grid = heatmapGrid(
      [day("2026-12-01", { alpha: 30 })],
      heatmapMonths(december)
    );

    expect(cell(grid, 5, 1)).toEqual({ char: "█", color: "red" });
    expect(cell(grid, 5, 2)).toEqual({ char: "·", color: "none" });
  });

  it("builds the legend from the span top three and the mixed total", () => {
    const grid = heatmapGrid(
      [
        day("2026-12-01", { alpha: 100 }),
        day("2026-12-02", { beta: 60 }),
        day("2026-12-03", { gamma: 30 }),
        day("2026-12-04", { delta: 20 }),
      ],
      heatmapMonths(december)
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
        day("2026-12-01", { alpha: 10 }),
        day("2026-12-02", { beta: 5 }),
      ],
      heatmapMonths(december)
    );

    expect(grid.legend).toEqual([
      { workspace: "alpha", color: "red", minutes: 10 },
      { workspace: "beta", color: "yellow", minutes: 5 },
    ]);
    expect(grid.neutralMinutes).toBe(0);
  });

  it("colors a single workspace day with the first palette color", () => {
    const grid = heatmapGrid(
      [day("2026-12-01", { alpha: 5 })],
      heatmapMonths(december)
    );

    expect(grid.top).toEqual([
      { workspace: "alpha", color: "red", minutes: 5 },
    ]);
    expect(cell(grid, 5, 1).color).toBe("red");
    expect(grid.legend).toEqual([
      { workspace: "alpha", color: "red", minutes: 5 },
    ]);
  });

  it("has no legend and no colors when the span has no tracked time", () => {
    const grid = heatmapGrid([], heatmapMonths(december));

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
