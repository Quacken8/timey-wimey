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
  spanLabel: string;
  lines: HeatmapCell[][];
  days: HeatmapDay[];
  top: HeatmapTop[];
  neutralMinutes: number;
  legend: HeatmapLegendEntry[];
};

/** Lightest character is reserved for days without tracked time. */
const density = ["·", "░", "▒", "▓", "█"];
const palette: HeatmapPaletteColor[] = ["red", "yellow", "purple"];
const noWorkspace = "no workspace";
const monthColumns = 31;
const monthLabelWidth = 7;
const labelGap = "  ";
const spanMonths = 6;

/** Oldest first, ending with the month that contains the anchor. */
export function heatmapMonths(anchor: dayjs.Dayjs): dayjs.Dayjs[] {
  const last = anchor.startOf("month");
  const months: dayjs.Dayjs[] = [];

  for (let offset = spanMonths - 1; offset >= 0; offset--) {
    months.push(last.subtract(offset, "month"));
  }

  return months;
}

/**
 * Groups the tracked rows of the given months into local days with
 * per-workspace minutes. A row counts when it was working or its window was
 * focused.
 */
export function buildHeatmapDays(
  rows: DBRowSelect[],
  months: dayjs.Dayjs[]
): HeatmapDay[] {
  const monthKeys = new Set(months.map((month) => month.format("YYYY-MM")));
  const byDay = new Map<string, HeatmapDay>();

  for (const row of rows) {
    if (!row.working && !row.window_focused) continue;
    const date = dayjs(row.date);
    if (!monthKeys.has(date.format("YYYY-MM"))) continue;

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

function labelCells(label: string): HeatmapCell[] {
  return [...label.padEnd(monthLabelWidth), ...labelGap].map((char) => ({
    char,
    color: "none",
  }));
}

function spanLabelFor(months: dayjs.Dayjs[]): string {
  if (months.length === 0) return "";
  const first = months[0];
  const last = months[months.length - 1];

  if (first.year() === last.year()) {
    return `${first.format("MMM")} – ${last.format("MMM YYYY")}`;
  }

  return `${first.format("MMM YYYY")} – ${last.format("MMM YYYY")}`;
}

/**
 * Builds an ascii heatmap with one row per month and one column per day of
 * the month, oldest month first. Cell density is the day's tracked minutes
 * relative to the busiest day of its own month; cell color is the day's
 * dominant workspace when that workspace is one of the span's top three and
 * leads by 1.3x.
 */
export function heatmapGrid(
  days: HeatmapDay[],
  months: dayjs.Dayjs[]
): HeatmapGrid {
  const monthKeys = new Set(months.map((month) => month.format("YYYY-MM")));
  const spanDays = days.filter((day) =>
    monthKeys.has(day.dayKey.slice(0, 7))
  );
  const top = topWorkspaces(spanDays);

  const daysByMonth = new Map<string, HeatmapDay[]>();
  for (const day of spanDays) {
    const monthKey = day.dayKey.slice(0, 7);
    const bucket = daysByMonth.get(monthKey) ?? [];
    bucket.push(day);
    daysByMonth.set(monthKey, bucket);
  }

  const cellByDay = new Map<string, HeatmapCell>();
  for (const month of months) {
    const monthDays = daysByMonth.get(month.format("YYYY-MM")) ?? [];
    const busiest = Math.max(0, ...monthDays.map((day) => day.totalMinutes));

    for (const day of monthDays) {
      cellByDay.set(day.dayKey, cellForDay(day, top, busiest));
    }
  }

  let neutralMinutes = 0;
  for (const day of spanDays) {
    if (cellByDay.get(day.dayKey)?.color === "neutral") {
      neutralMinutes += day.totalMinutes;
    }
  }

  const lines = months.map((month) => {
    const first = month.startOf("month");
    const daysInMonth = first.daysInMonth();
    const cells = labelCells(first.format("YYYY-MM"));

    for (let dayNumber = 1; dayNumber <= monthColumns; dayNumber++) {
      if (dayNumber > daysInMonth) {
        cells.push({ char: " ", color: "none" });
        continue;
      }
      const dayKey = first.date(dayNumber).format("YYYY-MM-DD");
      cells.push(cellByDay.get(dayKey) ?? { char: density[0], color: "none" });
    }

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
    spanLabel: spanLabelFor(months),
    lines,
    days: spanDays,
    top,
    neutralMinutes,
    legend,
  };
}
