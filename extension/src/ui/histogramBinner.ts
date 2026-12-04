import type { DBRowSelect } from "../db/schema";
export type HistogramData = {
  workingHours: number;
  focusedHours: number;
  label: string;
}[];
import dayjs from "dayjs";
import weekOfYear from "dayjs/plugin/weekOfYear";

dayjs.extend(weekOfYear);

export function binForHistogram(
  data: DBRowSelect[],
  from: dayjs.Dayjs,
  to: dayjs.Dayjs
): HistogramData {
  if (data.length === 0) return [];
  const period = getPeriodOfRange(from, to);
  let currDay = from.startOf(period).subtract(1, period);
  let bins: HistogramData = [];

  const rows: DBRowSelect[] = [
    ...data,
    {
      interval_minutes: 0,
      current_file: null,
      workspace: null,
      working: false,
      id: 0,
      last_commit_hash: null,
      branch: null,
      tag: null,
      window_focused: false,
      focused_seconds: 0,
      date: to.toDate(),
    },
  ];

  for (const row of rows) {
    const rowDay = dayjs(row.date).startOf(period);
    while (
      rowDay.isAfter(currDay.endOf(period)) &&
      currDay.add(1, period).isBefore(to)
    ) {
      currDay = currDay.add(1, period);
      bins.push({
        workingHours: 0,
        focusedHours: 0,
        label: formatWithAccuracy(currDay, period),
      });
    }
    const lastBin = bins.at(-1);
    if (lastBin === undefined) {
      continue;
    }
    lastBin.workingHours += (+row.working * row.interval_minutes) / 60;
    lastBin.focusedHours += (+row.window_focused * row.interval_minutes) / 60;
  }

  return bins;
}

export function getPeriodOfRange(from: dayjs.Dayjs, to: dayjs.Dayjs): Period {
  const shortWindow = 1.5;
  for (const era of periodsFromLargest) {
    const length =
      era === "weeks"
        ? to.diff(from, "days", true) / 7
        : to.diff(from, era);
    if (length > shortWindow) return era;
  }
  return periodsFromLargest.at(-1)!;
}
const periodsFromLargest = <const>[
  "years",
  "months",
  "weeks",
  "days",
  "hours",
  "minutes",
  "seconds",
  "milliseconds",
];
export type Period = (typeof periodsFromLargest)[number];
const formattingStrings: FormattingStrings = {
  years: ["YYYY", undefined],
  months: ["MMM", "YYYY"],
  weeks: ["w", "YYYY"],
  days: ["DD.M.", "YYYY"],
  hours: ["HH:mm", "MMM D YYYY"],
  minutes: ["HH:mm", "MMM D YYYY"],
  seconds: ["HH:mm:ss", "MMM D YYYY"],
  milliseconds: ["HH:mm:ss.SSS", "MMM D YYYY"],
};
export type FormattingStrings = {
  [period in Period]: PeriodFormattingString;
};

export type PeriodFormattingString = [
  thisPeriod: string,
  largerPeriod: string | undefined
];
function formatWithAccuracy(
  date: dayjs.Dayjs | Date,
  accuracy: Period
): string {
  date = dayjs(date);

  if (accuracy === "weeks") {
    return `${formattingStrings.weeks[0]}${String(date.week()).padStart(2, "0")}`;
  }

  return date.format(formattingStrings[accuracy][0]);
}
