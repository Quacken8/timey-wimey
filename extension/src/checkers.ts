import { Checker, CheckerSetuper } from "./types";
import * as vscode from "vscode";
import { subscribe } from "./utils";
import dayjs from "dayjs";
import { gitlogPromise } from "gitlog";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FocusTransition, focusStateAt, focusedSecondsBetween } from "./focus";

const execFileAsync = promisify(execFile);

const gitOutput = async (args: string[]): Promise<string> => {
  const { stdout } = await execFileAsync("git", args, {
    encoding: "utf8",
    windowsHide: true,
  });
  return stdout.trim();
};

/** Checks current time */
export const timeChecherSetup: CheckerSetuper = () => {
  return async (span) => {
    return {
      key: "timestamp",
      value: dayjs(span.end),
    };
  };
};

export type TimeEntry = {
  key: "timestamp";
  value: dayjs.Dayjs;
};

/** Sets up a checker that checks whether the user has worked in the last cycle */
export const workingCheckerSetup: CheckerSetuper = (context, notify) => {
  let working: boolean = false;
  subscribe(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length === 0) return;
      working = true;
      if (vscode.window.state.focused) notify?.();
    }),
    context
  );

  const check: Checker = async () => {
    const wasWorking = working;
    working = false;
    return {
      key: "working",
      value: wasWorking,
    };
  };
  check.estimate = () => [{ key: "working", value: working }];
  return check;
};

/** Sets up a checker that measures how long the window was focused during the
 * flushed span, and whether it was focused at any point of it */
export const windowsFocusedCheckerSetup: CheckerSetuper = (context, notify) => {
  let transitions: FocusTransition[] = [];
  let focusedAtStart: boolean = vscode.window.state.focused;
  subscribe(
    vscode.window.onDidChangeWindowState((event) => {
      transitions.push({ t: Date.now(), focused: event.focused });
      if (event.focused) notify?.();
    }),
    context
  );
  const check: Checker = async (span) => {
    const focusedSeconds = focusedSecondsBetween(
      transitions,
      span.start,
      span.end,
      focusedAtStart
    );
    focusedAtStart = focusStateAt(transitions, span.end, focusedAtStart);
    transitions = transitions.filter((transition) => transition.t > span.end);
    return [
      {
        key: "focused_seconds",
        value: focusedSeconds,
      },
      {
        key: "window_focused",
        value: focusedSeconds > 0 || vscode.window.state.focused,
      },
    ];
  };
  check.estimate = (span) => [
    {
      key: "focused_seconds",
      value: focusedSecondsBetween(
        transitions,
        span.start,
        span.end,
        focusStateAt(transitions, span.start, focusedAtStart)
      ),
    },
  ];
  return check;
};

/** Checks what is the root of the current workspace */
export const workspaceCheckerSetup: CheckerSetuper = (context) => {
  let workspaceWhenLastWorked: string | undefined;
  subscribe(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length === 0) return;
      workspaceWhenLastWorked =
        vscode.workspace.getWorkspaceFolder(event.document.uri)?.uri.fsPath ??
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    }),
    context
  );
  return async () => {
    const value =
      workspaceWhenLastWorked ??
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    workspaceWhenLastWorked = undefined;
    return {
      key: "workspace",
      value,
    };
  };
};

/** Checks the file of the last text change in the flushed span */
export const openFileCheckerSetup: CheckerSetuper = (context) => {
  let fileWhenLastWorked: string | undefined = undefined;

  subscribe(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length > 0) {
        fileWhenLastWorked = event.document.uri.fsPath;
      }
    }),
    context
  );

  return async () => {
    const value = fileWhenLastWorked;
    fileWhenLastWorked = undefined;
    return {
      key: "current_file",
      value,
    };
  };
};

/** Checks hash of last commit */
export const lastCommitCheckerSetup: CheckerSetuper = () => {
  return async () => {
    const rootFolder =
      vscode.workspace.workspaceFolders?.[0].uri.fsPath.replace(
        /^file:\/\//,
        ""
      );
    let hash;
    try {
      hash = rootFolder
        ? await gitlogPromise({
            repo: rootFolder,
            number: 1,
            fields: ["hash"] as const,
          }).then((log) => log[0].hash)
        : undefined;
    } catch (e) {
      hash = undefined;
    }
    return {
      key: "last_commit_hash",
      value: hash,
    };
  };
};

/** Checks the checked out branch of the workspace worked in during the span */
export const branchCheckerSetup: CheckerSetuper = (context) => {
  let workspaceWhenLastWorked: string | undefined;
  subscribe(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length === 0) return;
      workspaceWhenLastWorked =
        vscode.workspace.getWorkspaceFolder(event.document.uri)?.uri.fsPath ??
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    }),
    context
  );
  return async () => {
    const workspace =
      workspaceWhenLastWorked ??
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    workspaceWhenLastWorked = undefined;
    let branch: string | undefined;
    if (workspace !== undefined) {
      try {
        const abbreviated = await gitOutput([
          "-C",
          workspace,
          "rev-parse",
          "--abbrev-ref",
          "HEAD",
        ]);
        if (abbreviated === "HEAD") {
          branch = await gitOutput([
            "-C",
            workspace,
            "rev-parse",
            "--short",
            "HEAD",
          ]).catch(() => "detached");
        } else {
          branch = abbreviated === "" ? undefined : abbreviated;
        }
      } catch {
        branch = undefined;
      }
    }
    return {
      key: "branch",
      value: branch,
    };
  };
};

export const defaultCheckers: CheckerSetuper[] = [
  timeChecherSetup,
  windowsFocusedCheckerSetup,
  workingCheckerSetup,
  workspaceCheckerSetup,
  openFileCheckerSetup,
  lastCommitCheckerSetup,
  branchCheckerSetup,
];
