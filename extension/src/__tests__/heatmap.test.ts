import dayjs from "dayjs";
import { heatmapGrid } from "../ui/heatmapGrid";
import type { HistogramData } from "../ui/histogramBinner";

const december = dayjs("2026-12-04");

function bins(...values: number[]): HistogramData {
  return values.map((workingHours, index) => ({
    workingHours,
    focusedHours: workingHours,
    label: `${String(index + 1).padStart(2, "0")}.12.`,
  }));
}

describe("heatmapGrid", () => {
  it("lays December 2026 out Monday first and labels the month", () => {
    const grid = heatmapGrid(bins(), december);

    expect(grid.monthLabel).toBe("December 2026");
    expect(grid.lines).toHaveLength(7);
    expect(grid.lines.map((line) => line[0])).toEqual([
      "M",
      "T",
      "W",
      "T",
      "F",
      "S",
      "S",
    ]);
    // 1 Dec 2026 is a Tuesday, so the first Monday column is empty.
    expect(grid.lines[0]).toBe("M   · · · ·");
    expect(grid.lines[1]).toBe("T · · · · ·");
  });

  it("puts a day in the right cell and scales density over the month max", () => {
    // 1st = 1 min, 2nd = 15, 3rd = 16, 4th = 30, 5th = 45, 6th = 60 (max).
    const grid = heatmapGrid(
      bins(1 / 60, 15 / 60, 16 / 60, 30 / 60, 45 / 60, 1),
      december
    );

    expect(grid.lines[1]).toBe("T ░ · · · ·");
    expect(grid.lines[2]).toBe("W ░ · · · ·");
    expect(grid.lines[3]).toBe("T ▒ · · · ·");
    expect(grid.lines[4]).toBe("F ▒ · · ·");
    expect(grid.lines[5]).toBe("S ▓ · · ·");
    expect(grid.lines[6]).toBe("S █ · · ·");
  });

  it("shows a full empty grid when the month has no bins", () => {
    const grid = heatmapGrid([], december);

    expect(grid.monthLabel).toBe("December 2026");
    expect(grid.lines[1]).toBe("T · · · · ·");
    expect(grid.lines[6]).toBe("S · · · ·");
  });

  it("accepts unpadded day labels and ignores unparseable ones", () => {
    const grid = heatmapGrid(
      [
        { workingHours: 1, focusedHours: 1, label: "1." },
        { workingHours: 5, focusedHours: 5, label: "Nov" },
      ],
      december
    );

    expect(grid.lines[1][2]).toBe("█");
    expect(grid.lines[1].slice(4)).not.toContain("█");
  });
});
