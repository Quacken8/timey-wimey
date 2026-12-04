import type { DatabaseSync } from "node:sqlite";
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  max,
  or,
  type SQL,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { migrate } from "drizzle-orm/sqlite-proxy/migrator";
import dayjs from "dayjs";
import * as vscode from "vscode";
import { entries, parseForDB, type DBRowSelect } from "./schema";
import type { CheckerOutput } from "../types";
import { minutesToString } from "../ui/parseForUI";
import { dateSetLength } from "../ui/dateSetLength";
import { getPeriodOfRange } from "../ui/histogramBinner";

const busyTimeoutMs = 5000;
let sharedDB: Promise<DB> | undefined;

type DatabaseSyncConstructor = typeof DatabaseSync;

function loadDatabaseSyncConstructor(): DatabaseSyncConstructor {
  try {
    const sqlite: typeof import("node:sqlite") = require("node:sqlite");
    return sqlite.DatabaseSync;
  } catch {
    const message =
      "Timey Wimey needs VS Code 1.101 or newer because it uses the SQLite that ships with VS Code. Please update VS Code.";
    vscode.window.showErrorMessage(message);
    throw new Error(message);
  }
}

export async function getDB(context: vscode.ExtensionContext): Promise<DB> {
  if (sharedDB === undefined) {
    sharedDB = openDB(context).catch((error) => {
      sharedDB = undefined;
      throw error;
    });
  }
  return sharedDB;
}

async function openDB(context: vscode.ExtensionContext): Promise<DB> {
  const databaseFolder = vscode.Uri.joinPath(context.globalStorageUri, "db");
  await vscode.workspace.fs.createDirectory(databaseFolder);
  const databasePath = vscode.Uri.joinPath(databaseFolder, "db.sqlite").fsPath;
  const migrationsFolder = vscode.Uri.joinPath(
    context.extensionUri,
    "drizzle"
  ).fsPath;
  return new DB(databasePath, migrationsFolder);
}

export const reduceToPerRepo = (rows: DBRowSelect[]) =>
  rows.reduce<Record<string, number>>((acc, row) => {
    const key = row.workspace ?? "no workspace";
    const workingMinutes = row.working ? row.interval_minutes : 0;
    if (acc[key]) {
      acc[key] += workingMinutes;
    } else {
      acc[key] = workingMinutes;
    }
    return acc;
  }, {});

/** DB backed by the SQLite bundled with Node (and therefore with VS Code).
 *
 * Drizzle talks to it through the async proxy driver, but every call below the
 * proxy callback is synchronous, so queries are serialized and the data is on
 * disk before an operation resolves.
 */
export class DB {
  readonly #database: DatabaseSync;
  readonly #db: ReturnType<typeof drizzle>;
  readonly #databasePath: string;
  readonly #ready: Promise<void>;
  #migrated = false;

  constructor(databasePath: string, migrationsFolder: string) {
    const DatabaseSync = loadDatabaseSyncConstructor();
    this.#databasePath = databasePath;
    this.#database = new DatabaseSync(databasePath);
    this.#database.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`);
    this.#db = drizzle(async (sql, params, method) => {
      const statement = this.#database.prepare(sql);
      if (method === "run") {
        statement.run(...params);
        return { rows: [] };
      }
      if (method === "get") {
        const row = statement.get(...params);
        return { rows: row === undefined ? [] : [Object.values(row)] };
      }
      return { rows: statement.all(...params).map((row) => Object.values(row)) };
    });
    this.#ready = this.#migrate(migrationsFolder)
      .then(() => {
        this.#migrated = true;
      })
      .catch((error) => {
        console.error("Timey Wimey: database migration failed", error);
      });
  }

  async #migrate(migrationsFolder: string): Promise<void> {
    await migrate(
      this.#db,
      async (queries) => {
        if (queries.length === 0) {
          return;
        }
        this.#database.exec("BEGIN");
        try {
          for (const query of queries) {
            this.#database.exec(query);
          }
          this.#database.exec("COMMIT");
        } catch (error) {
          this.#database.exec("ROLLBACK");
          throw error;
        }
      },
      { migrationsFolder }
    );
  }

  getFilePath() {
    return this.#databasePath;
  }

  async getWorkspaces(): Promise<string[]> {
    await this.#ready;
    const rows = await this.#db
      .select({ workspace: entries.workspace })
      .from(entries)
      .groupBy(entries.workspace)
      .orderBy(desc(max(entries.date)));
    return rows.map((row) => row.workspace ?? "no workspace");
  }

  async getTodaysWork(): Promise<string> {
    const now = dayjs();
    const startOfToday = now.startOf("day");
    const intervals = (await this.getRows(startOfToday, now)).filter(
      (row) => row.working || row.window_focused
    );

    const total = dateSetLength(intervals);

    return minutesToString(total);
  }

  async getRows(
    from: dayjs.Dayjs,
    to: dayjs.Dayjs,
    workspaces?: string[]
  ): Promise<DBRowSelect[]> {
    await this.#ready;
    const period = getPeriodOfRange(from, to);
    const start = from.startOf(period);
    const conditions: SQL[] = [
      gte(entries.date, start.unix()),
      lte(entries.date, to.unix()),
    ];
    if (workspaces !== undefined) {
      if (workspaces.length === 0) {
        return [];
      }
      const named = workspaces.filter(
        (workspace) => workspace !== "no workspace"
      );
      const workspaceCondition = or(
        named.length > 0 ? inArray(entries.workspace, named) : undefined,
        named.length !== workspaces.length ? isNull(entries.workspace) : undefined
      );
      if (workspaceCondition !== undefined) {
        conditions.push(workspaceCondition);
      }
    }
    const rows = await this.#db
      .select()
      .from(entries)
      .where(and(...conditions));
    return rows.map((row) => ({
      ...row,
      date: new Date(row.date * 1000),
    }));
  }

  async insert(row: Promise<CheckerOutput>[]) {
    await this.#ready;
    const resolved = parseForDB(await Promise.all(row));
    return this.#db.insert(entries).values(resolved).run();
  }

  /** Inserts a row without awaiting anything, for deactivation */
  insertSync(row: CheckerOutput[]): void {
    if (!this.#migrated) {
      throw new Error("Timey Wimey: the database is not ready yet.");
    }
    const parsed = parseForDB(row);
    this.#database
      .prepare(
        `INSERT INTO entries (date, interval_minutes, working, window_focused, focused_seconds, workspace, current_file, last_commit_hash, branch, tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        parsed.date,
        parsed.interval_minutes,
        parsed.working ? 1 : 0,
        parsed.window_focused ? 1 : 0,
        parsed.focused_seconds ?? 0,
        parsed.workspace ?? null,
        parsed.current_file ?? null,
        parsed.last_commit_hash ?? null,
        parsed.branch ?? null,
        parsed.tag ?? null
      );
  }

  async getLineCount({
    workspace,
    date,
  }: {
    workspace: string | undefined;
    date: dayjs.Dayjs | undefined;
  }): Promise<number> {
    await this.#ready;
    const conditions: SQL[] = [];
    if (workspace !== undefined) {
      conditions.push(
        workspace === "no workspace"
          ? isNull(entries.workspace)
          : eq(entries.workspace, workspace)
      );
    }
    if (date !== undefined) {
      conditions.push(lt(entries.date, date.unix()));
    }
    const [row] = await this.#db
      .select({ total: count() })
      .from(entries)
      .where(and(...conditions));
    return row?.total ?? 0;
  }

  async deleteRows(arg: { workspace: string } | { date: dayjs.Dayjs }) {
    await this.#ready;
    const condition =
      "workspace" in arg
        ? arg.workspace === "no workspace"
          ? isNull(entries.workspace)
          : eq(entries.workspace, arg.workspace)
        : lt(entries.date, arg.date.unix());
    return this.#db.delete(entries).where(condition).run();
  }
}
