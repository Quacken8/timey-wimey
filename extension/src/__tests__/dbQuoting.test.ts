jest.mock("vscode", () => ({}), { virtual: true });

import { spawnSync } from "child_process";
import { buildInsertQuery } from "../db/db";
import { migrationQuery, type DBRowInsert } from "../db/schema";

const hostileValues = [
  "a'b",
  "line one\nline two",
  "héllo 🐈",
  "",
  "'; DROP TABLE entries; --",
  "2024-01-01",
  String.raw`C:\Users\someone\file.txt`,
  "x'4142'",
];

const textColumns = ["workspace", "current_file", "last_commit_hash"];

function makeRow(value: string, index: number): DBRowInsert {
  return {
    date: index + 1,
    interval_minutes: 5,
    working: true,
    window_focused: false,
    workspace: value,
    current_file: value,
    last_commit_hash: value,
    custom: value,
  };
}

function hex(value: string): string {
  return Buffer.from(value, "utf8").toString("hex").toUpperCase();
}

test("hostile text values survive insertion and readback", () => {
  const rows = hostileValues.map(makeRow);
  const select = textColumns
    .map((column) => `coalesce(hex(${column}), '<null>')`)
    .join(" || '|' || ");
  const sql = [
    migrationQuery + ";",
    ...rows.map((row) => buildInsertQuery(row) + ";"),
    `SELECT ${select} FROM entries ORDER BY date;`,
  ].join("\n");

  const result = spawnSync("sqlite3", [":memory:"], {
    input: sql,
    encoding: "utf8",
  });

  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);

  const readBack = result.stdout
    .trim()
    .split("\n")
    .map((line) => line.split("|"));

  expect(readBack).toHaveLength(hostileValues.length);
  for (const [index, value] of hostileValues.entries()) {
    expect(readBack[index]).toEqual([
      hex(value),
      hex(value),
      hex(value),
    ]);
  }
});
