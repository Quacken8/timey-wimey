import dayjs from "dayjs";
import type { DBRowSelect } from "../db/schema";
import { binForHistogram, getPeriodOfRange } from "../ui/histogramBinner";

let nextId = 1;

function row(
  stop: number,
  minutes: number,
  working = true,
  focused = working
): DBRowSelect {
  return {
    id: nextId++,
    date: new Date(stop * 1000),
    interval_minutes: minutes,
    working,
    window_focused: focused,
    focused_seconds: focused ? minutes * 60 : 0,
    branch: null,
    tag: null,
    workspace: null,
    current_file: null,
    last_commit_hash: null,
  };
}

const NOV_1 = dayjs("2026-11-01T00:00:00");
const DEC_1 = dayjs("2026-12-01T00:00:00");

test("a range ending exactly on a bucket boundary creates no phantom bin", () => {
  const bins = binForHistogram([], NOV_1, DEC_1);
  expect(bins).toHaveLength(0);
});

test("a month range shows a bucket for every day and none past the range", () => {
  const bins = binForHistogram([row(DEC_1.unix(), 15)], NOV_1, DEC_1);
  const labels = bins.map((bin) => bin.label);
  expect(labels).toHaveLength(30);
  expect(labels[0]).toBe("01.11.");
  expect(labels.at(-1)).toBe("30.11.");
  expect(labels).not.toContain("01.12.");
});

test("a row dated exactly at the end of the range lands in the previous bucket", () => {
  const bins = binForHistogram([row(DEC_1.unix(), 15)], NOV_1, DEC_1);
  expect(bins.at(-1)?.workingHours).toBeCloseTo(0.25);
  expect(bins.at(-1)?.focusedHours).toBeCloseTo(0.25);
});

test("a range ending mid-bucket includes that bucket", () => {
  const bins = binForHistogram(
    [row(dayjs("2026-11-02T10:00:00").unix(), 15)],
    NOV_1,
    dayjs("2026-11-02T15:00:00")
  );
  expect(bins).toHaveLength(2);
  expect(bins.at(-1)?.label).toBe("02.11.");
  expect(bins.at(-1)?.workingHours).toBeCloseTo(0.25);
});

test("untracked rows contribute nothing to their bucket", () => {
  const bins = binForHistogram(
    [row(dayjs("2026-11-02T10:00:00").unix(), 15, false)],
    NOV_1,
    dayjs("2026-11-03T15:00:00")
  );
  for (const bin of bins) {
    expect(bin.workingHours).toBe(0);
    expect(bin.focusedHours).toBe(0);
  }
});

test("working and focused hours are counted independently", () => {
  const bins = binForHistogram(
    [
      row(dayjs("2026-11-02T10:00:00").unix(), 15, true, false),
      row(dayjs("2026-11-02T10:05:00").unix(), 20, false, true),
    ],
    NOV_1,
    dayjs("2026-11-02T15:00:00")
  );
  const bin = bins.at(-1);
  expect(bin?.workingHours).toBeCloseTo(0.25);
  expect(bin?.focusedHours).toBeCloseTo(20 / 60);
});

test("a one-month range bins by day", () => {
  expect(getPeriodOfRange(NOV_1, NOV_1.add(1, "month"))).toBe("days");
});

test("ranges up to 92 days bin by day", () => {
  expect(getPeriodOfRange(NOV_1, NOV_1.add(92, "days"))).toBe("days");
});

test("ranges beyond 92 days bin by week", () => {
  expect(
    getPeriodOfRange(NOV_1, NOV_1.add(92, "days").add(1, "hour"))
  ).toBe("weeks");
});

test("a six-month range bins by week", () => {
  expect(getPeriodOfRange(NOV_1, NOV_1.add(6, "months"))).toBe("weeks");
});

test("ranges up to 2.5 years bin by week", () => {
  expect(
    getPeriodOfRange(NOV_1, NOV_1.add(912, "days").add(12, "hours"))
  ).toBe("weeks");
});

test("ranges beyond 2.5 years bin by month", () => {
  expect(
    getPeriodOfRange(NOV_1, NOV_1.add(912, "days").add(13, "hours"))
  ).toBe("months");
});

test("a three-year range bins by month", () => {
  expect(getPeriodOfRange(NOV_1, NOV_1.add(3, "years"))).toBe("months");
});

test("weekly bins use compact week labels", () => {
  const bins = binForHistogram(
    [row(NOV_1.add(1, "day").unix(), 15)],
    NOV_1,
    NOV_1.add(6, "months")
  );
  expect(bins[0]?.label).toMatch(/^w\d{2}$/);
});
