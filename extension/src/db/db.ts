import { CheckerOutput } from "../types";
import {
  type DBRowInsert,
  type DBRowSelect,
  migrationQuery,
  parseForDB,
  tableCols,
} from "./schema";
import dayjs from "dayjs";
import * as vscode from "vscode";
import { minutesToString } from "../ui/parseForUI";
import { dateSetLength } from "../ui/dateSetLength";
import { spawn, execSync } from "child_process";
import { getPeriodOfRange } from "../ui/histogramBinner";

const busyTimeoutMs = 5000;
let sharedDB: DB | undefined;
let sharedDBCommand: string | undefined;

export async function getDB(context: vscode.ExtensionContext): Promise<DB> {
  const sqliteInvoker =
    vscode.workspace.getConfiguration("timeyWimey").get<string>("dbCommand") ??
    "sqlite3";
  if (sharedDB === undefined || sharedDBCommand !== sqliteInvoker) {
    sharedDB = new DB(context, sqliteInvoker);
    sharedDBCommand = sqliteInvoker;
  }
  return sharedDB;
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

/// just something so fucked up it's likely it won't appear in any filename
const stdOutColSeparator = "]:]]:]]::";
const stdOutRowSeparator = "[:[[:[[::";

type InsertColumn = Exclude<(typeof tableCols)[number], "id">;
const insertColumns = tableCols.filter(
  (column): column is InsertColumn => column !== "id"
);

function sqlText(value: string): string {
  const hex = Buffer.from(value, "utf8").toString("hex");
  return `CAST(x'${hex}' AS TEXT)`;
}

function sqlValue(
  value: string | number | boolean | null | undefined
): string {
  if (value === undefined || value === null) {
    return "NULL";
  }
  if (typeof value === "boolean") {
    return value ? "1" : "0";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`Cannot store non-finite number ${value} in database`);
    }
    return String(value);
  }
  return sqlText(value);
}

export function buildInsertQuery(row: DBRowInsert): string {
  return `INSERT INTO entries (${insertColumns.join(", ")}) VALUES (${insertColumns
    .map((column) => sqlValue(row[column]))
    .join(", ")})`;
}

function executeSQLiteCommand({
  sqliteInvoker,
  dbFileUri,
  sqliteCommands,
  query,
}: {
  sqliteInvoker: string;
  dbFileUri: string;
  sqliteCommands: string[];
  query: string;
}): Promise<string> {
  return new Promise((resolve, reject) => {
    const sqlite3 = spawn(sqliteInvoker, [
      ...sqliteCommands.flatMap((c) => [`-cmd`, `${c}`]),
      "-cmd",
      `.timeout ${busyTimeoutMs}`,
      `${vscode.Uri.parse(dbFileUri)
        .fsPath.replace(/^file:\/\//, "")
        .replace(/^\\\\/, "\\")}`,
      `${query}`,
    ]);

    let stdout = "";
    let stderr = "";

    sqlite3.stdout.on("data", (data) => {
      stdout += data;
    });

    sqlite3.stderr.on("data", (data) => {
      stderr += data;
    });

    sqlite3.on("error", reject);

    sqlite3.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Sqlite error (exit code ${code}): ${stderr}`));
      } else {
        resolve(stdout);
      }
    });
  });
}

/** DB that actually uses the sqlite3 that is availible on the machine
 */
class DB {
  #context: vscode.ExtensionContext;
  #sqliteInvoker: string;
  #queue: Promise<unknown> = Promise.resolve();
  constructor(context: vscode.ExtensionContext, sqliteInvoker: string) {
    try {
      execSync(`${sqliteInvoker} --version`, { stdio: "ignore" });
    } catch {
      const message = `Timey: ${sqliteInvoker} command not availible on the machine! You can install it here: https://www.sqlite.org/download.html. Don't forget to put it in PATH availble to vscode`;
      vscode.window.showErrorMessage(message);
      throw new Error(message);
    }
    this.#context = context;
    this.#sqliteInvoker = sqliteInvoker;
    const migration = this.#enqueue(() => this.doMigrate());
    migration.catch((error) => {
      console.error("Timey: database migration failed", error);
    });
  }

  #enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(operation);
    this.#queue = result.catch(() => undefined);
    return result;
  }

  async getWorkspaces() {
    return this.#enqueue(async () => {
      const rawOut = await executeSQLiteCommand({
        sqliteInvoker: this.#sqliteInvoker,
        dbFileUri: this.getFilePath(),
        sqliteCommands: [
          `.separator '${stdOutColSeparator}' '${stdOutRowSeparator}'`,
        ],
        query:
          "SELECT workspace FROM entries GROUP BY workspace ORDER BY MAX(date) DESC;",
      });
      const res = rawOut
        .split(stdOutRowSeparator)
        .slice(0, -1)
        .map((row) =>
          row.split(stdOutColSeparator)[0] === ""
            ? "no workspace"
            : row.split(stdOutColSeparator)[0]
        );
      return res;
    });
  }

  getFolderPath() {
    return vscode.Uri.joinPath(
      this.#context.globalStorageUri,
      "db"
    ).fsPath.replace(/^file:\/\//, "");
  }

  getFilePath() {
    return vscode.Uri.joinPath(
      vscode.Uri.parse(this.getFolderPath()),
      "db.sqlite"
    ).fsPath.replace(/^file:\/\//, "");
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
    const period = getPeriodOfRange(from, to);
    from = from.startOf(period);
    const sqliteCommands = [
      `.separator '${stdOutColSeparator}' '${stdOutRowSeparator}'`,
    ];
    let query = `SELECT * FROM entries WHERE date BETWEEN ${from.unix()} AND ${to.unix()}`;
    if (workspaces !== undefined) {
      if (workspaces.length === 0) {
        return Promise.resolve([]);
      }
      const named = workspaces.filter(
        (workspace): workspace is string => workspace !== "no workspace"
      );
      const conditions: string[] = [];
      if (named.length > 0) {
        conditions.push(
          `workspace IN (${named.map((workspace) => sqlText(workspace)).join(", ")})`
        );
      }
      if (named.length !== workspaces.length) {
        conditions.push("workspace IS NULL");
      }
      query += ` AND (${conditions.join(" OR ")})`;
    }
    const rawOut = await this.#enqueue(() =>
      executeSQLiteCommand({
        sqliteInvoker: this.#sqliteInvoker,
        dbFileUri: this.getFilePath(),
        sqliteCommands,
        query,
      })
    );
    const possiblyNull: (x: string) => null | string = (x: string) =>
      x === "" ? null : x;
    if (rawOut === "") return [];
    const res = rawOut
      .split(stdOutRowSeparator)
      .slice(0, -1)
      .map((row) => {
        const s = row.split(stdOutColSeparator);
        return {
          id: Number(s[0]),
          date: new Date(Number(s[1]) * 1000),
          interval_minutes: Number(s[2]),
          working: Boolean(Number(s[3])),
          window_focused: Boolean(Number(s[4])),
          workspace: s[5],
          current_file: possiblyNull(s[6]),
          last_commit_hash: possiblyNull(s[7]),
          custom: possiblyNull(s[8]),
        };
      });
    return res;
  }

  async insert(row: Promise<CheckerOutput>[]) {
    const resolved = parseForDB(await Promise.all(row));
    return this.#enqueue(() =>
      executeSQLiteCommand({
        sqliteInvoker: this.#sqliteInvoker,
        dbFileUri: this.getFilePath(),
        sqliteCommands: [],
        query: buildInsertQuery(resolved),
      })
    );
  }

  public async getLineCount({
    workspace,
    date,
  }: {
    workspace: string | undefined;
    date: dayjs.Dayjs | undefined;
  }): Promise<number> {
    let query = "SELECT COUNT(*) FROM entries";
    const conditions: string[] = [];

    if (workspace !== undefined) {
      conditions.push(
        workspace === "no workspace"
          ? "workspace IS NULL"
          : `workspace = ${sqlText(workspace)}`
      );
    }

    if (date !== undefined) {
      conditions.push(`date < ${date.unix()}`);
    }

    if (conditions.length > 0) {
      query += " WHERE " + conditions.join(" AND ");
    }

    const rawOut = await this.#enqueue(() =>
      executeSQLiteCommand({
        sqliteInvoker: this.#sqliteInvoker,
        dbFileUri: this.getFilePath(),
        sqliteCommands: [],
        query,
      })
    );
    return Number(rawOut);
  }

  public async deleteRows(
    arg:
      | {
          workspace: string;
        }
      | {
          date: dayjs.Dayjs;
        }
  ) {
    let query = "DELETE FROM entries";
    if ("workspace" in arg) {
      query +=
        arg.workspace === "no workspace"
          ? " WHERE workspace IS NULL"
          : ` WHERE workspace = ${sqlText(arg.workspace)}`;
    } else {
      query += ` WHERE date < ${arg.date.unix()}`;
    }

    return this.#enqueue(() =>
      executeSQLiteCommand({
        sqliteInvoker: this.#sqliteInvoker,
        dbFileUri: this.getFilePath(),
        sqliteCommands: [],
        query,
      })
    );
  }

  async doMigrate() {
    await vscode.workspace.fs.createDirectory(
      vscode.Uri.joinPath(this.#context.globalStorageUri, "db")
    );

    const query = `PRAGMA busy_timeout = ${busyTimeoutMs}; ${migrationQuery}`;
    await executeSQLiteCommand({
      sqliteInvoker: this.#sqliteInvoker,
      dbFileUri: this.getFilePath(),
      sqliteCommands: [],
      query,
    });
  }
}
