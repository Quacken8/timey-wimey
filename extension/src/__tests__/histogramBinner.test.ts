import dayjs from "dayjs";
import type { DBRowSelect } from "../db/schema";
import { binForHistogram } from "../ui/histogramBinner";

let nextId = 1;

function row(
  stop: number,
  minutes: number,
  tracked = true
): DBRowSelect {
  return {
    id: nextId++,
    date: new Date(stop * 1000),
    interval_minutes: minutes,
    working: tracked,
    window_focused: tracked,
    focused_seconds: tracked ? minutes * 60 : 0,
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

test("last month shows no bucket for the first day of the next month", () => {
  const bins = binForHistogram([row(DEC_1.unix(), 15)], NOV_1, DEC_1);
  const labels = bins.map((bin) => bin.label);
  expect(labels).not.toContain("01.12.");
  expect(labels[0]).toBe("01.11.");
});

test("a row dated exactly at the end of the range lands in the previous bucket", () => {
  const bins = binForHistogram([row(DEC_1.unix(), 15)], NOV_1, DEC_1);
  expect(bins.at(-1)?.workingHours).toBeCloseTo(0.25);
});

test("a range ending mid-bucket includes that bucket", () => {
  const bins = binForHistogram(
    [row(dayjs("2026-11-02T10:00:00").unix(), 15)],
    NOV_1,
    dayjs("2026-11-02T15:00:00")
  );
  expect(bins).toHaveLength(39);
  expect(bins.at(-1)?.label).toBe("14:00");
  expect(
    bins.filter((bin) => bin.label === "10:00").at(-1)?.workingHours
  ).toBeCloseTo(0.25);
});

test("untracked rows contribute nothing to their bucket", () => {
  const bins = binForHistogram(
    [row(dayjs("2026-11-02T10:00:00").unix(), 15, false)],
    NOV_1,
    dayjs("2026-11-03T15:00:00")
  );
  for (const bin of bins) {
    expect(bin.workingHours).toBe(0);
  }
});
