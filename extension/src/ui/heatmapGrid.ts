import type dayjs from "dayjs";
import type { HistogramData } from "./histogramBinner";

export type HeatmapGrid = {
  monthLabel: string;
  lines: string[];
};

/** Lightest character is reserved for days without tracked time. */
const density = ["·", "░", "▒", "▓", "█"];
const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * Builds an ascii month grid: one column per week, one row per weekday
 * (Monday first). Cell density is the day's tracked minutes relative to the
 * busiest day of that month.
 */
export function heatmapGrid(
  bins: HistogramData,
  month: dayjs.Dayjs
): HeatmapGrid {
  const first = month.startOf("month");
  const daysInMonth = first.daysInMonth();

  const minutesByDay = new Map<number, number>();
  for (const bin of bins) {
    const day = Number.parseInt(bin.label, 10);
    if (!Number.isInteger(day) || day < 1 || day > daysInMonth) continue;
    minutesByDay.set(day, (minutesByDay.get(day) ?? 0) + bin.workingHours * 60);
  }

  const busiest = Math.max(0, ...minutesByDay.values());
  const charFor = (day: number): string => {
    const minutes = minutesByDay.get(day) ?? 0;
    if (minutes <= 0 || busiest <= 0) return density[0];
    const level = Math.min(4, Math.max(1, Math.ceil((minutes / busiest) * 4)));
    return density[level];
  };

  // Monday-first offset of the first day of the month.
  const offset = (first.day() + 6) % 7;
  const columns = Math.ceil((offset + daysInMonth) / 7);

  const lines = weekdays.map((weekday, row) => {
    const cells: string[] = [];
    for (let column = 0; column < columns; column++) {
      const day = column * 7 + row - offset + 1;
      cells.push(day >= 1 && day <= daysInMonth ? charFor(day) : " ");
    }
    return `${weekday} ${cells.join(" ")}`.trimEnd();
  });

  return { monthLabel: first.format("MMMM YYYY"), lines };
}
