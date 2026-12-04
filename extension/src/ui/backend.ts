import * as vscode from "vscode";
import type { DBRowSelect } from "../db/schema";
import { getDB } from "../db/db";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { getMostUsedFiles, summarize } from "./parseForUI";
import type { SummaryData } from "./parseForUI";
import { branchStats, commitStats, tagStats } from "./gitStats";
import type { StatsEntry } from "./gitStats";
import { workspaceStats } from "./workspaceStats";
import { binForHistogram } from "./histogramBinner";
import type { HistogramData } from "./histogramBinner";
import { buildHeatmapDays, heatmapGrid } from "./heatmapGrid";
import type { HeatmapGrid } from "./heatmapGrid";
import type { CheckerOutput } from "../types";
import { MAX_TAG_LENGTH } from "../sessionTag";
import { getAliases } from "../settingsHandler";

dayjs.extend(customParseFormat);

export type FullDataAnswer = {
  address: number;
  content: DBRowSelect[];
};

export type WorkspacesAnswer = {
  address: number;
  content: {
    workspaces: string[];
    aliases: Record<string, string>;
  };
};

export type SummaryAnswer = {
  address: number;
  content: SummaryData;
};

export type TopFilesAnswer = {
  address: number;
  content: Record<string, number>;
};

export type StatsAnswer = {
  address: number;
  content: StatsEntry[];
};

export type FileSelectAnswer = {
  address: number;
  content: string;
};

export type FolderSelectAnswer = {
  address: number;
  content: string;
};

export type HistogramAnswer = {
  address: number;
  content: HistogramData;
};

export type HeatmapAnswer = {
  address: number;
  content: HeatmapGrid & { aliases: Record<string, string> };
};

export type InsertResult = { status: "inserted" } | { status: "cancelled" };

export type RemoveResult =
  | { status: "deleted"; rows: number | undefined }
  | { status: "cancelled" };

export type InsertDialogAnswer = {
  address: number;
  content: InsertResult;
};

export type RemoveDialogAnswer = {
  address: number;
  content: RemoveResult;
};

export type ErrorAnswer = {
  address: number;
  error: string;
};

export type FullDataQuery = {
  type: "fullData";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
};

export type WorkspacesQuery = {
  type: "workspaces";
  address: number;
};

export type SummaryQuery = {
  type: "summary";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
};

export type TopFilesQuery = {
  type: "topFiles";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
  number: number;
};

export type BranchStatsQuery = {
  type: "branchStats";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
};

export type CommitStatsQuery = {
  type: "commitStats";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
};

export type TagStatsQuery = {
  type: "tagStats";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
};

export type WorkspaceTotalsQuery = {
  type: "workspaceTotals";
  address: number;
  from: Date;
  to: Date;
};

export type HistogramQuery = {
  type: "histogram";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
};

export type HeatmapQuery = {
  type: "heatmap";
  address: number;
  from: Date;
  to: Date;
  workspaces: string[];
};

export type FileSelectQuery = {
  type: "selectFile";
  address: number;
};

export type FolderSelectQuery = {
  type: "selectFolder";
  address: number;
};

export type InsertDialogQuery = {
  type: "openInsert";
  address: number;
  workspace: string | undefined;
};

export type RemoveDialogQuery = {
  type: "openRemove";
  address: number;
};

export type Query =
  | FullDataQuery
  | WorkspacesQuery
  | SummaryQuery
  | TopFilesQuery
  | BranchStatsQuery
  | CommitStatsQuery
  | TagStatsQuery
  | WorkspaceTotalsQuery
  | FileSelectQuery
  | FolderSelectQuery
  | HistogramQuery
  | HeatmapQuery
  | InsertDialogQuery
  | RemoveDialogQuery;

export type Answer =
  | FullDataAnswer
  | WorkspacesAnswer
  | SummaryAnswer
  | TopFilesAnswer
  | StatsAnswer
  | FileSelectAnswer
  | FolderSelectAnswer
  | HistogramAnswer
  | HeatmapAnswer
  | InsertDialogAnswer
  | RemoveDialogAnswer
  | ErrorAnswer;

export function registerApiReplies(
  panel: vscode.WebviewPanel,
  context: vscode.ExtensionContext
) {
  panel.webview.onDidReceiveMessage(async (message: Query) => {
    const address = message.address;
    const reply = (content: unknown) => {
      panel.webview.postMessage({ address, content });
    };
    const fail = (reason: unknown) => {
      panel.webview.postMessage({
        address,
        error: reason instanceof Error ? reason.message : String(reason),
      });
    };

    try {
      const db = await getDB(context);
      switch (message.type) {
        case "fullData":
          reply(
            await db.getRows(
              dayjs(message.from),
              dayjs(message.to),
              message.workspaces
            )
          );
          break;
        case "workspaces":
          reply({ workspaces: await db.getWorkspaces(), aliases: getAliases() });
          break;
        case "summary":
          reply(
            summarize(
              await db.getRows(
                dayjs(message.from),
                dayjs(message.to),
                message.workspaces
              )
            )
          );
          break;
        case "topFiles": {
          const rows = await db.getRows(
            dayjs(message.from),
            dayjs(message.to),
            message.workspaces
          );
          reply(getMostUsedFiles(rows, message.number));
          break;
        }
        case "branchStats": {
          const rows = await db.getRows(
            dayjs(message.from),
            dayjs(message.to),
            message.workspaces
          );
          reply(branchStats(rows));
          break;
        }
        case "commitStats": {
          const rows = await db.getRows(
            dayjs(message.from),
            dayjs(message.to),
            message.workspaces
          );
          reply(await commitStats(rows));
          break;
        }
        case "tagStats": {
          const rows = await db.getRows(
            dayjs(message.from),
            dayjs(message.to),
            message.workspaces
          );
          reply(tagStats(rows));
          break;
        }
        case "workspaceTotals":
          reply(
            workspaceStats(
              await db.getRows(dayjs(message.from), dayjs(message.to))
            )
          );
          break;
        case "histogram": {
          const from = dayjs(message.from);
          const to = dayjs(message.to);
          reply(
            binForHistogram(
              await db.getRows(from, to, message.workspaces),
              from,
              to
            )
          );
          break;
        }
        case "heatmap": {
          const from = dayjs(message.from);
          const to = dayjs(message.to);
          // Ranges from the date buttons end at midnight of the next period,
          // so step back a millisecond before picking the month to show.
          const anchor = to.isAfter(from) ? to.subtract(1, "millisecond") : to;
          const month = anchor.startOf("month");
          const monthEnd = month.endOf("month");
          const rows = await db.getRows(month, monthEnd, message.workspaces);
          reply({
            ...heatmapGrid(buildHeatmapDays(rows, month), month),
            aliases: getAliases(),
          });
          break;
        }
        case "selectFile": {
          const selected = await vscode.window.showOpenDialog({
            canSelectMany: false,
            openLabel: "Select File",
            canSelectFolders: false,
            canSelectFiles: true,
          });
          reply(selected?.[0]?.fsPath.replace(/^file:\/\//, "") ?? "");
          break;
        }
        case "selectFolder": {
          const selected = await vscode.window.showOpenDialog({
            canSelectMany: false,
            openLabel: "Select Workspace",
            canSelectFolders: true,
            canSelectFiles: false,
          });
          reply(selected?.[0]?.fsPath.replace(/^file:\/\//, "") ?? "");
          break;
        }
        case "openInsert":
          reply(await showInsertDialogs(db, message.workspace));
          break;
        case "openRemove":
          reply(await showRemoveDialogs(db));
          break;
        default:
          fail(new Error("Unknown request"));
      }
    } catch (reason) {
      fail(reason);
    }
  });
}

type Database = Awaited<ReturnType<typeof getDB>>;

const timestampFormat = "YYYY-MM-DD HH:mm";
const allWorkspacesLabel = "All workspaces";

function parseTimestamp(value: string): dayjs.Dayjs | undefined {
  const parsed = dayjs(value, timestampFormat, true);
  return parsed.isValid() ? parsed : undefined;
}

async function askTimestamp(): Promise<dayjs.Dayjs | undefined> {
  const value = await vscode.window.showInputBox({
    title: "Insert entry",
    prompt: `Timestamp (${timestampFormat})`,
    value: dayjs().format(timestampFormat),
    validateInput: (input) =>
      parseTimestamp(input) === undefined
        ? `Use the format ${timestampFormat}`
        : undefined,
  });
  return value === undefined ? undefined : parseTimestamp(value);
}

async function askInterval(): Promise<number | undefined> {
  const value = await vscode.window.showInputBox({
    title: "Insert entry",
    prompt: "How many minutes does this entry cover?",
    value: "5",
    validateInput: (input) => {
      const minutes = Number(input);
      if (input.trim() === "" || !Number.isFinite(minutes) || minutes < 0) {
        return "Enter a non-negative number of minutes";
      }
      return undefined;
    },
  });
  return value === undefined ? undefined : Number(value);
}

async function askOptional(
  prompt: string,
  placeHolder: string,
  maxLength?: number
): Promise<string | undefined> {
  const value = await vscode.window.showInputBox({
    title: "Insert entry",
    prompt,
    placeHolder,
    validateInput: (input) =>
      maxLength !== undefined && input.trim().length > maxLength
        ? `Use at most ${maxLength} characters`
        : undefined,
  });
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

async function showInsertDialogs(
  db: Database,
  workspace: string | undefined
): Promise<InsertResult> {
  const timestamp = await askTimestamp();
  if (timestamp === undefined) {
    return { status: "cancelled" };
  }

  const interval = await askInterval();
  if (interval === undefined) {
    return { status: "cancelled" };
  }

  const currentFile = await askOptional("File (optional)", "path/to/file");
  const tag = await askOptional(
    "Tag (optional)",
    "e.g. meeting",
    MAX_TAG_LENGTH
  );

  const entries: CheckerOutput[] = [
    { key: "timestamp", value: timestamp },
    { key: "interval_minutes", value: interval },
    { key: "working", value: true },
    { key: "window_focused", value: true },
    { key: "focused_seconds", value: interval * 60 },
    {
      key: "workspace",
      value: workspace === "no workspace" ? undefined : workspace,
    },
    { key: "current_file", value: currentFile },
    { key: "last_commit_hash", value: undefined },
    { key: "tag", value: tag },
  ];

  await db.insert(entries.map((entry) => Promise.resolve(entry)));
  return { status: "inserted" };
}

async function countEntries(
  db: Database,
  workspace: string | undefined
): Promise<number | undefined> {
  try {
    return await db.getLineCount({ workspace, date: undefined });
  } catch {
    return undefined;
  }
}

async function showRemoveDialogs(db: Database): Promise<RemoveResult> {
  const workspaces = await db.getWorkspaces();
  const picked = await vscode.window.showQuickPick(
    [
      {
        label: allWorkspacesLabel,
        description: "delete entries from every workspace",
      },
      ...workspaces.map((workspace) => ({ label: workspace })),
    ],
    {
      title: "Remove entries",
      placeHolder: "Choose what to remove",
    }
  );
  if (picked === undefined) {
    return { status: "cancelled" };
  }

  const all = picked.label === allWorkspacesLabel;
  const rows = await countEntries(db, all ? undefined : picked.label);
  const amount =
    rows === undefined
      ? "The selected entries"
      : `${rows} ${rows === 1 ? "entry" : "entries"}`;
  const scope = all ? "every workspace" : `workspace "${picked.label}"`;

  const confirmation = await vscode.window.showWarningMessage(
    `${amount} from ${scope} will be deleted. This cannot be undone.`,
    { modal: true },
    "Delete"
  );
  if (confirmation !== "Delete") {
    return { status: "cancelled" };
  }

  for (const workspace of all ? workspaces : [picked.label]) {
    await db.deleteRows({ workspace });
  }
  return { status: "deleted", rows };
}
