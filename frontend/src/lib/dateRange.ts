export type DateRange = { from: Date; to: Date };

export type Granularity = "day" | "week" | "month";

const pad = (value: number) => String(value).padStart(2, "0");

const monthShortNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const monthLongNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatInput(date: Date): string {
  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  ].join("T");
}

export function formatDay(date: Date): string {
  return `${monthShortNames[date.getMonth()]} ${date.getDate()}`;
}

export function formatDateTime(date: Date): string {
  return `${formatDay(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDuration(milliseconds: number): string {
  const minutes = Math.round(milliseconds / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(milliseconds / 3600000);
  if (hours < 48) return `${hours} h`;
  const days = Math.round(milliseconds / 86400000);
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function formatRangeReadout(range: DateRange): string {
  const duration = range.to.getTime() - range.from.getTime();
  return `${formatDateTime(range.from)} → ${formatDateTime(
    range.to
  )} · ${formatDuration(duration)}`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds()
  );
}

export function addMonths(date: Date, months: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth() + months,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds()
  );
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function endOfDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999
  );
}

export function startOfWeek(date: Date): Date {
  return addDays(startOfDay(date), -((date.getDay() + 6) % 7));
}

export function endOfWeek(date: Date): Date {
  return new Date(addDays(startOfWeek(date), 7).getTime() - 1);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

export function startOfPeriod(
  anchor: Date,
  granularity: Granularity
): Date {
  if (granularity === "day") return startOfDay(anchor);
  if (granularity === "week") return startOfWeek(anchor);
  return startOfMonth(anchor);
}

export function endOfPeriod(anchor: Date, granularity: Granularity): Date {
  if (granularity === "day") return endOfDay(anchor);
  if (granularity === "week") return endOfWeek(anchor);
  return endOfMonth(anchor);
}

export function stepPeriod(
  anchor: Date,
  granularity: Granularity,
  steps: number
): Date {
  if (granularity === "day") return addDays(anchor, steps);
  if (granularity === "week") return addDays(anchor, steps * 7);
  return addMonths(anchor, steps);
}

export function periodRange(
  anchor: Date,
  granularity: Granularity,
  now: Date
): DateRange {
  const from = startOfPeriod(anchor, granularity);
  const end = endOfPeriod(anchor, granularity);
  return { from, to: end.getTime() > now.getTime() ? now : end };
}

export function periodLabel(anchor: Date, granularity: Granularity): string {
  if (granularity === "day") return formatDay(startOfDay(anchor));
  if (granularity === "week") {
    return `${formatDay(startOfWeek(anchor))} – ${formatDay(
      endOfWeek(anchor)
    )}`;
  }
  return `${monthLongNames[anchor.getMonth()]} ${anchor.getFullYear()}`;
}

export function matchesGranularity(
  range: DateRange,
  granularity: Granularity,
  now: Date = new Date()
): boolean {
  if (range.from.getTime() !== startOfPeriod(range.from, granularity).getTime()) {
    return false;
  }
  const end = endOfPeriod(range.from, granularity);
  if (end.getTime() < now.getTime()) {
    return range.to.getTime() === end.getTime();
  }
  return (
    range.to.getTime() >= range.from.getTime() &&
    range.to.getTime() <= now.getTime()
  );
}

export function matchPreset(
  range: DateRange,
  now: Date = new Date()
): { granularity: Granularity; anchor: Date } | undefined {
  const granularities: Granularity[] = ["day", "week", "month"];
  for (const granularity of granularities) {
    if (matchesGranularity(range, granularity, now)) {
      return {
        granularity,
        anchor: startOfPeriod(range.from, granularity),
      };
    }
  }
  return undefined;
}

export function defaultRange(): DateRange {
  const now = new Date();
  return { from: startOfMonth(now), to: now };
}

export function parseRange(from: string, to: string): DateRange | undefined {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    return undefined;
  }
  return { from: fromDate, to: toDate };
}
