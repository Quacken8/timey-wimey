jest.mock(
  "vscode",
  () => ({ window: { showErrorMessage: jest.fn() } }),
  { virtual: true }
);

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import dayjs from "dayjs";
import { DB } from "../db/db";
import type { CheckerOutput } from "../types";

const migrationsFolder = path.join(__dirname, "..", "..", "drizzle");

const productionCreateTable =
  "CREATE TABLE 'entries' ('id' integer PRIMARY KEY AUTOINCREMENT NOT NULL, 'date' integer NOT NULL, 'interval_minutes' real NOT NULL, 'working' integer NOT NULL, 'window_focused' integer NOT NULL,\t'workspace' text,\t'current_file' text,\t'last_commit_hash' text, 'custom' text)";

const baseTimestamp = 1_700_000_000;

const temporaryFolders: string[] = [];

function temporaryDatabasePath(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "timey-wimey-"));
  temporaryFolders.push(folder);
  return path.join(folder, "db.sqlite");
}

function entriesFor(value: string | undefined, date: number): CheckerOutput[] {
  return [
    { key: "timestamp", value: dayjs.unix(date) },
    { key: "interval_minutes", value: 5 },
    { key: "working", value: true },
    { key: "window_focused", value: false },
    { key: "focused_seconds", value: 30 },
    { key: "workspace", value },
    { key: "current_file", value },
    { key: "last_commit_hash", value },
    { key: "branch", value },
    { key: "tag", value },
  ];
}

async function insertValue(
  db: DB,
  value: string | undefined,
  date: number
): Promise<void> {
  await db.insert(
    entriesFor(value, date).map((entry) => Promise.resolve(entry))
  );
}

function tableNames(databasePath: string): string[] {
  const database = new DatabaseSync(databasePath);
  try {
    const rows = database
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      )
      .all();
    return rows.map((row) => String(row.name));
  } finally {
    database.close();
  }
}

function migrationCount(databasePath: string): number {
  const database = new DatabaseSync(databasePath);
  try {
    const row = database
      .prepare("SELECT COUNT(*) AS total FROM __drizzle_migrations")
      .get();
    return Number(row?.total ?? 0);
  } finally {
    database.close();
  }
}

function columnsOfEntries(databasePath: string) {
  const database = new DatabaseSync(databasePath);
  try {
    return database
      .prepare("PRAGMA table_info(entries)")
      .all()
      .map((row) => ({
        name: String(row.name),
        type: String(row.type),
        notNull: Number(row.notnull),
        primaryKey: Number(row.pk),
      }));
  } finally {
    database.close();
  }
}

function createPopulatedProductionDatabase(
  databasePath: string,
  values: string[]
): void {
  const database = new DatabaseSync(databasePath);
  try {
    database.exec(productionCreateTable);
    const insert = database.prepare(
      "INSERT INTO entries (date, interval_minutes, working, window_focused, workspace, current_file, last_commit_hash, custom) VALUES (?, 5, 1, 0, ?, ?, ?, ?)"
    );
    values.forEach((value, index) => {
      insert.run(baseTimestamp + index, value, value, value, value);
    });
  } finally {
    database.close();
  }
}

afterAll(() => {
  for (const folder of temporaryFolders) {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("hostile text values survive insertion and readback", async () => {
  const db = new DB(temporaryDatabasePath(), migrationsFolder);
  const values = [
    "a'b",
    "line one\nline two",
    "héllo 🐈",
    "",
    "'; DROP TABLE entries; --",
    "2024-01-01",
    String.raw`C:\Users\someone\file.txt`,
    "x'4142'",
    "a\u0000b",
  ];

  for (const [index, value] of values.entries()) {
    await insertValue(db, value, baseTimestamp + index);
  }

  const rows = await db.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + values.length + 1)
  );
  rows.sort((a, b) => a.date.getTime() - b.date.getTime());

  expect(rows).toHaveLength(values.length);
  for (const [index, value] of values.entries()) {
    expect(rows[index]).toMatchObject({
      date: new Date((baseTimestamp + index) * 1000),
      interval_minutes: 5,
      working: true,
      window_focused: false,
      focused_seconds: 30,
      workspace: value,
      current_file: value,
      last_commit_hash: value,
      branch: value,
      tag: value,
    });
  }
});

test("tag round-trips and defaults to NULL", async () => {
  const db = new DB(temporaryDatabasePath(), migrationsFolder);
  await insertValue(db, "meeting", baseTimestamp);
  const untagged = entriesFor("plain", baseTimestamp + 1).filter(
    (entry) => entry.key !== "tag"
  );
  await db.insert(untagged.map((entry) => Promise.resolve(entry)));

  const rows = await db.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + 10)
  );
  rows.sort((a, b) => a.date.getTime() - b.date.getTime());

  expect(rows.map((row) => row.tag)).toEqual(["meeting", null]);
});

test("NULL workspace is visible, countable and deletable", async () => {
  const db = new DB(temporaryDatabasePath(), migrationsFolder);
  await insertValue(db, undefined, baseTimestamp + 1);
  await insertValue(db, "alpha", baseTimestamp + 2);
  await insertValue(db, "", baseTimestamp + 3);

  const allRows = await db.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + 10)
  );
  expect(allRows).toHaveLength(3);
  expect(allRows.map((row) => row.workspace).sort()).toEqual(
    [null, "", "alpha"].sort()
  );

  const nullWorkspaceRows = await db.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + 10),
    ["no workspace"]
  );
  expect(nullWorkspaceRows).toHaveLength(1);
  expect(nullWorkspaceRows[0].workspace).toBeNull();

  const namedWorkspaceRows = await db.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + 10),
    ["alpha", "no workspace"]
  );
  expect(namedWorkspaceRows).toHaveLength(2);

  expect(
    await db.getRows(
      dayjs.unix(baseTimestamp),
      dayjs.unix(baseTimestamp + 10),
      []
    )
  ).toEqual([]);

  expect(await db.getWorkspaces()).toEqual(
    expect.arrayContaining(["no workspace", "", "alpha"])
  );

  expect(
    await db.getLineCount({ workspace: "no workspace", date: undefined })
  ).toBe(1);
  expect(
    await db.getLineCount({ workspace: "alpha", date: undefined })
  ).toBe(1);
  expect(await db.getLineCount({ workspace: undefined, date: undefined })).toBe(
    3
  );
  expect(
    await db.getLineCount({
      workspace: undefined,
      date: dayjs.unix(baseTimestamp + 3),
    })
  ).toBe(2);

  await db.deleteRows({ workspace: "no workspace" });
  expect(
    await db.getLineCount({ workspace: "no workspace", date: undefined })
  ).toBe(0);
  expect(
    await db.getLineCount({ workspace: "alpha", date: undefined })
  ).toBe(1);

  await db.deleteRows({ date: dayjs.unix(baseTimestamp + 10) });
  expect(await db.getLineCount({ workspace: undefined, date: undefined })).toBe(
    0
  );
});

test("synchronous insert writes a complete row", async () => {
  const databasePath = temporaryDatabasePath();
  const db = new DB(databasePath, migrationsFolder);
  await db.getLineCount({ workspace: undefined, date: undefined });

  db.insertSync(entriesFor("sync", baseTimestamp));

  const rows = await db.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + 10)
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    date: new Date(baseTimestamp * 1000),
    interval_minutes: 5,
    working: true,
    window_focused: false,
    focused_seconds: 30,
    workspace: "sync",
    current_file: "sync",
    last_commit_hash: "sync",
    branch: "sync",
    tag: "sync",
  });
});

test("migration tolerates an existing populated database", async () => {
  const databasePath = temporaryDatabasePath();
  createPopulatedProductionDatabase(databasePath, ["first", "second"]);

  const db = new DB(databasePath, migrationsFolder);
  expect(await db.getLineCount({ workspace: undefined, date: undefined })).toBe(
    2
  );
  const rows = await db.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + 10)
  );
  expect(rows.map((row) => row.workspace).sort()).toEqual(["first", "second"]);
  expect(rows.map((row) => row.focused_seconds)).toEqual([0, 0]);
  expect(columnsOfEntries(databasePath).map((column) => column.name)).toEqual([
    "id",
    "date",
    "interval_minutes",
    "working",
    "window_focused",
    "workspace",
    "current_file",
    "last_commit_hash",
    "custom",
    "focused_seconds",
    "branch",
    "tag",
  ]);

  const reopened = new DB(databasePath, migrationsFolder);
  expect(
    await reopened.getLineCount({ workspace: undefined, date: undefined })
  ).toBe(2);
  await insertValue(reopened, "third", baseTimestamp + 3);
  expect(
    await reopened.getLineCount({ workspace: undefined, date: undefined })
  ).toBe(3);
  const migratedRows = await reopened.getRows(
    dayjs.unix(baseTimestamp),
    dayjs.unix(baseTimestamp + 10)
  );
  expect(
    migratedRows
      .filter((row) => row.workspace === "third")
      .map((row) => row.focused_seconds)
  ).toEqual([30]);
  expect(tableNames(databasePath)).toEqual(["__drizzle_migrations", "entries"]);
  expect(migrationCount(databasePath)).toBe(4);
});

test("migration creates the table on an empty database", async () => {
  const databasePath = temporaryDatabasePath();
  const db = new DB(databasePath, migrationsFolder);

  expect(await db.getLineCount({ workspace: undefined, date: undefined })).toBe(
    0
  );
  await insertValue(db, "written after migration", baseTimestamp);
  expect(await db.getLineCount({ workspace: undefined, date: undefined })).toBe(
    1
  );
  expect(tableNames(databasePath)).toEqual(["__drizzle_migrations", "entries"]);
  expect(migrationCount(databasePath)).toBe(4);
  expect(columnsOfEntries(databasePath)).toEqual([
    { name: "id", type: "INTEGER", notNull: 1, primaryKey: 1 },
    { name: "date", type: "INTEGER", notNull: 1, primaryKey: 0 },
    { name: "interval_minutes", type: "REAL", notNull: 1, primaryKey: 0 },
    { name: "working", type: "INTEGER", notNull: 1, primaryKey: 0 },
    { name: "window_focused", type: "INTEGER", notNull: 1, primaryKey: 0 },
    { name: "workspace", type: "TEXT", notNull: 0, primaryKey: 0 },
    { name: "current_file", type: "TEXT", notNull: 0, primaryKey: 0 },
    { name: "last_commit_hash", type: "TEXT", notNull: 0, primaryKey: 0 },
    { name: "focused_seconds", type: "REAL", notNull: 1, primaryKey: 0 },
    { name: "branch", type: "TEXT", notNull: 0, primaryKey: 0 },
    { name: "tag", type: "TEXT", notNull: 0, primaryKey: 0 },
  ]);
});
