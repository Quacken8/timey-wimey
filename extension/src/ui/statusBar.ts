import dayjs from "dayjs";
import * as vscode from "vscode";
import { subscribe } from "../utils";
import { RepeatingSaver, StatusBarUpdater } from "../timer";
import { getDB } from "../db/db";
import type { DBRowSelect } from "../db/schema";
import { dateSetLength } from "./dateSetLength";
import { minutesToString } from "./parseForUI";
import { resolveWorkspaceAlias, workspaceBasename } from "../aliases";
import type { WorkspaceAliases } from "../aliases";
import { getAliases } from "../settingsHandler";

const NO_WORKSPACE = "no workspace";

export type WorkspaceBreakdown = {
  totalMinutes: number;
  workspaces: {
    workspace: string;
    label: string;
    minutes: number;
  }[];
};

export function todaysBreakdown(
  rows: DBRowSelect[],
  aliases: WorkspaceAliases = {}
): WorkspaceBreakdown {
  const intervals = rows.filter((row) => row.working || row.window_focused);
  const groups = new Map<string, DBRowSelect[]>();

  for (const row of intervals) {
    const key = row.workspace ?? NO_WORKSPACE;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [row]);
    } else {
      group.push(row);
    }
  }

  const workspaces = [...groups.entries()]
    .map(([workspace, groupRows]) => ({
      workspace,
      label:
        workspace === NO_WORKSPACE
          ? NO_WORKSPACE
          : resolveWorkspaceAlias(workspace, aliases) ??
            (workspaceBasename(workspace) || NO_WORKSPACE),
      minutes: dateSetLength(groupRows),
    }))
    .sort(
      (a, b) => b.minutes - a.minutes || a.label.localeCompare(b.label)
    );

  return { totalMinutes: dateSetLength(intervals), workspaces };
}

export function formatBreakdown(breakdown: WorkspaceBreakdown): string {
  const header = `**Today by workspace** — ${minutesToString(
    breakdown.totalMinutes
  )}`;
  if (breakdown.workspaces.length === 0) {
    return `${header}\n\nNothing tracked yet today.`;
  }

  const lines = breakdown.workspaces.map(({ workspace, label, minutes }) => {
    const fullPath =
      workspace === NO_WORKSPACE
        ? ""
        : workspace.replace(/^file:\/\//, "");
    const detail =
      fullPath !== "" && fullPath !== label
        ? `  \n  \`${fullPath}\``
        : "";
    return `- **${label}** — ${minutesToString(minutes)}${detail}`;
  });

  return `${header}\n\n${lines.join("\n")}`;
}

export const subscribeStatusBar = async (
  updater: StatusBarUpdater,
  context: vscode.ExtensionContext,
  saver: RepeatingSaver
) => {
  const db = await getDB(context);
  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  statusBarItem.name = "Timey Wimey";
  statusBarItem.command = "timeyWimey.showStats";

  let tooltipMarkdown: string | undefined;
  let accessibilityLabel: string | undefined;

  const refresh = async (): Promise<number> => {
    const now = dayjs();
    const rows = await db.getRows(now.startOf("day"), now);
    const breakdown = todaysBreakdown(rows, getAliases());

    const markdown = formatBreakdown(breakdown);
    if (markdown !== tooltipMarkdown) {
      tooltipMarkdown = markdown;
      statusBarItem.tooltip = new vscode.MarkdownString(markdown);
    }

    const label = `Timey Wimey: ${minutesToString(
      breakdown.totalMinutes
    )} today`;
    if (label !== accessibilityLabel) {
      accessibilityLabel = label;
      statusBarItem.accessibilityInformation = { label, role: "button" };
    }

    return breakdown.totalMinutes;
  };

  statusBarItem.text = minutesToString(await refresh());
  statusBarItem.show();

  subscribe(statusBarItem, context);
  updater.statusBarItem = statusBarItem;
  updater.getTodaysFlushedMinutes = refresh;
  updater.getLiveEstimate = () => saver.liveEstimate();
  subscribe(
    saver.onLiveEstimateChange(() => updater.refreshLabel()),
    context
  );
  const started = await updater.startTimer();
  if (started !== "started") {
    console.error("StatusBarUpdater failed to start", started);
  }
};
