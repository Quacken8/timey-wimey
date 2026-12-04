import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { match } from "ts-pattern";
import type { CheckerOutput } from "../types";

export const entries = sqliteTable("entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: integer("date").notNull(),
  interval_minutes: real("interval_minutes").notNull(),
  working: integer("working", { mode: "boolean" }).notNull(),
  window_focused: integer("window_focused", { mode: "boolean" }).notNull(),
  focused_seconds: real("focused_seconds").notNull().default(0),
  workspace: text("workspace"),
  current_file: text("current_file"),
  last_commit_hash: text("last_commit_hash"),
  branch: text("branch"),
  tag: text("tag"),
});

export type DBRowInsert = typeof entries.$inferInsert;

export type DBRowSelect = {
  id: number;
  date: Date;
  interval_minutes: number;
  working: boolean;
  window_focused: boolean;
  focused_seconds: number;
  workspace: string | null;
  current_file: string | null;
  last_commit_hash: string | null;
  branch: string | null;
  tag: string | null;
};

const requiredKeys: CheckerOutput["key"][] = [
  "timestamp",
  "interval_minutes",
  "working",
  "window_focused",
];

export function parseForDB(row: CheckerOutput[]): DBRowInsert {
  const parsedRow: DBRowInsert = {
    date: 0,
    interval_minutes: 0,
    working: false,
    window_focused: false,
    focused_seconds: 0,
    workspace: null,
    current_file: null,
    last_commit_hash: null,
    branch: null,
    tag: null,
  };

  for (const entry of row) {
    match(entry)
      .with({ key: "timestamp" }, (e) => {
        parsedRow.date = e.value.unix();
      })
      .with({ key: "workspace" }, (e) => {
        parsedRow.workspace = e.value ?? null;
      })
      .with({ key: "current_file" }, (e) => {
        parsedRow.current_file = e.value ?? null;
      })
      .with({ key: "last_commit_hash" }, (e) => {
        parsedRow.last_commit_hash = e.value ?? null;
      })
      .with({ key: "branch" }, (e) => {
        parsedRow.branch = e.value ?? null;
      })
      .with({ key: "tag" }, (e) => {
        parsedRow.tag = e.value ?? null;
      })
      .with({ key: "working" }, (e) => {
        parsedRow.working = e.value;
      })
      .with({ key: "window_focused" }, (e) => {
        parsedRow.window_focused = e.value;
      })
      .with({ key: "focused_seconds" }, (e) => {
        parsedRow.focused_seconds = e.value;
      })
      .with({ key: "interval_minutes" }, (e) => {
        parsedRow.interval_minutes = e.value;
      })
      .exhaustive();
  }

  const missing = requiredKeys.filter(
    (key) => !row.some((entry) => entry.key === key)
  );
  if (missing.length > 0) {
    throw new Error(
      `Trying to insert an incomplete row into the database. Missing: ${missing.join(
        ", "
      )}`
    );
  }

  return parsedRow;
}
