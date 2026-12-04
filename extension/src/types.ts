import dayjs from "dayjs";
import * as vscode from "vscode";

export type PromiseType<T> = T extends Promise<infer U> ? U : T;
export type JSONValue =
  | string
  | number
  | boolean
  | null
  | JSONValue[]
  | { [key: string]: JSONValue };

export type CheckerOutput =
  | TimeEntry
  | IntervalEntry
  | WorkingEntry
  | WindowFocusEntry
  | FocusedSecondsEntry
  | WorkspaceEntry
  | OpenFileEntry
  | LastCommitEntry
  | BranchEntry
  | CustomEntry;

export type FlushSpan = { start: number; end: number };

export type CheckerResult = CheckerOutput | CheckerOutput[];

export type Checker = (
  span: FlushSpan
) => CheckerResult | Promise<CheckerResult>;

export type CheckerSetuper = (context: vscode.ExtensionContext) => Checker;

export type TimeEntry = {
  key: "timestamp";
  value: dayjs.Dayjs;
};

export type IntervalEntry = {
  key: "interval_minutes";
  value: number;
};

export type WorkingEntry = {
  key: "working";
  value: boolean;
};

export type WindowFocusEntry = {
  key: "window_focused";
  value: boolean;
};

export type FocusedSecondsEntry = {
  key: "focused_seconds";
  value: number;
};

export type WorkspaceEntry = {
  key: "workspace";
  value: string | undefined;
};

export type OpenFileEntry = {
  key: "current_file";
  value: string | undefined;
};

export type LastCommitEntry = {
  key: "last_commit_hash";
  value: string | undefined;
};

export type BranchEntry = {
  key: "branch";
  value: string | undefined;
};

export type CustomEntry = {
  key: "custom";
  value: JSONValue;
};
