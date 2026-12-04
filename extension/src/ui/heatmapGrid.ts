import dayjs from "dayjs";
import type { DBRowSelect } from "../db/schema";

export type HeatmapPaletteColor = "red" | "yellow" | "purple";
export type HeatmapCellColor = HeatmapPaletteColor | "neutral" | "none";

export type HeatmapDay = {
  dayKey: string;
  totalMinutes: number;
  perWorkspace: Record<string, number>;
};

export type HeatmapCell = {
  char: string;
  color: HeatmapCellColor;
};

export type HeatmapTop = {
  workspace: string;
  color: HeatmapPaletteColor;
  minutes: number;
};

export type HeatmapLegendEntry = {
  workspace: string | null;
  color: HeatmapPaletteColor | "neutral";
  minutes: number;
};

export type HeatmapGrid = {
  monthLabel: string;
  lines: HeatmapCell[][];
  days: HeatmapDay[];
  top: HeatmapTop[];
  neutralMinutes: number;
  legend: HeatmapLegendEntry[];
};

/** Lightest character is reserved for days without tracked time. */
const density = ["·", "░", "▒", "▓", "█"];
const weekdays = ["M", "T", "W", "T", "F", "S", "S"];
const palette: HeatmapPaletteColor[] = ["red", "yellow", "purple"];
const noWorkspace = "no workspace";

/**
 * Groups the tracked rows of a month into local days with per-workspace
 * minutes. A row counts when it was working or its window was focused.
 */
export function buildHeatmapDays(
  rows: DBRowSelect[],
  month: dayjs.Dayjs
): HeatmapDay[] {
  const monthKey = month.format("YYYY-MM");
  const byDay = new Map<string, HeatmapDay>();

  for (const row of rows) {
    if (!row.working && !row.window_focused) continue;
    const date = dayjs(row.date);
    if (date.format("YYYY-MM") !== monthKey) continue;

    const dayKey = date.format("YYYY-MM-DD");
    const day = byDay.get(dayKey) ?? {
      dayKey,
      totalMinutes: 0,
      perWorkspace: {},
    };
    const workspace = row.workspace ?? noWorkspace;

    day.totalMinutes += row.interval_minutes;
    day.perWorkspace[workspace] =
      (day.perWorkspace[workspace] ?? 0) + row.interval_minutes;
    byDay.set(dayKey, day);
  }

  return [...byDay.values()].sort((a, b) => a.dayKey.localeCompare(b.dayKey));
}

function topWorkspaces(days: HeatmapDay[]): HeatmapTop[] {
  const totals = new Map<string, number>();

  for (const day of days) {
    for (const [workspace, minutes] of Object.entries(day.perWorkspace)) {
      totals.set(workspace, (totals.get(workspace) ?? 0) + minutes);
    }
  }

  return [...totals.entries()]
    .filter(([, minutes]) => minutes > 0)
    .sort(
      ([aWorkspace, aMinutes], [bWorkspace, bMinutes]) =>
        bMinutes - aMinutes || aWorkspace.localeCompare(bWorkspace)
    )
    .slice(0, palette.length)
    .map(([workspace, minutes], index) => ({
      workspace,
      color: palette[index],
      minutes,
    }));
}

function colorForDay(day: HeatmapDay, top: HeatmapTop[]): HeatmapCellColor {
  const ranked = Object.entries(day.perWorkspace).sort(
    ([aWorkspace, aMinutes], [bWorkspace, bMinutes]) =>
      bMinutes - aMinutes || aWorkspace.localeCompare(bWorkspace)
  );
  const dominant = ranked[0];
  if (dominant === undefined) return "none";

  const runnerUp = ranked[1]?.[1] ?? 0;
  if (dominant[1] * 10 < runnerUp * 13) return "neutral";

  return (
    top.find((entry) => entry.workspace === dominant[0])?.color ?? "neutral"
  );
}

function cellForDay(
  day: HeatmapDay | undefined,
  top: HeatmapTop[],
  busiest: number
): HeatmapCell {
  if (day === undefined || day.totalMinutes <= 0 || busiest <= 0) {
    return { char: density[0], color: "none" };
  }

  const level = Math.min(
    4,
    Math.max(1, Math.ceil((day.totalMinutes / busiest) * 4))
  );
  return { char: density[level], color: colorForDay(day, top) };
}

/**
 * Builds an ascii month grid: one column per week, one row per weekday
 * (Monday first). Cell density is the day's tracked minutes relative to the
 * busiest day of that month; cell color is the day's dominant workspace when
 * that workspace is one of the month's top three and leads by 1.3x.
 */
export function heatmapGrid(
  days: HeatmapDay[],
  month: dayjs.Dayjs
): HeatmapGrid {
  const first = month.startOf("month");
  const daysInMonth = first.daysInMonth();
  const busiest = Math.max(0, ...days.map((day) => day.totalMinutes));
  const top = topWorkspaces(days);

  const cellByDay = new Map<string, HeatmapCell>();
  for (const day of days) {
    cellByDay.set(day.dayKey, cellForDay(day, top, busiest));
  }

  let neutralMinutes = 0;
  for (const day of days) {
    if (cellByDay.get(day.dayKey)?.color === "neutral") {
      neutralMinutes += day.totalMinutes;
    }
  }

  // Monday-first offset of the first day of the month.
  const offset = (first.day() + 6) % 7;
  const columns = Math.ceil((offset + daysInMonth) / 7);

  const lines = weekdays.map((weekday, row) => {
    const cells: HeatmapCell[] = [
      { char: weekday, color: "none" },
      { char: " ", color: "none" },
    ];

    for (let column = 0; column < columns; column++) {
      if (column > 0) cells.push({ char: " ", color: "none" });
      const dayNumber = column * 7 + row - offset + 1;
      if (dayNumber < 1 || dayNumber > daysInMonth) {
        cells.push({ char: " ", color: "none" });
        continue;
      }
      const dayKey = first.date(dayNumber).format("YYYY-MM-DD");
      cells.push(cellByDay.get(dayKey) ?? cellForDay(undefined, top, busiest));
    }

    while (cells.at(-1)?.char === " ") cells.pop();
    return cells;
  });

  const legend: HeatmapLegendEntry[] = top.map((entry) => ({
    workspace: entry.workspace,
    color: entry.color,
    minutes: entry.minutes,
  }));
  if (neutralMinutes > 0) {
    legend.push({
      workspace: null,
      color: "neutral",
      minutes: neutralMinutes,
    });
  }

  return {
    monthLabel: first.format("MMMM YYYY"),
    lines,
    days,
    top,
    neutralMinutes,
    legend,
  };
}
