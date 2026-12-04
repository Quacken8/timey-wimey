import type {
  Answer,
  HistogramQuery,
  InsertDialogQuery,
  InsertResult,
  Query,
  RemoveDialogQuery,
  RemoveResult,
  SummaryQuery,
  TopFilesQuery,
  WorkspacesQuery,
  FileSelectQuery,
  FolderSelectQuery,
} from "@extension/src/ui/backend";
import type { HistogramData } from "@extension/src/ui/histogramBinner";
import type { SummaryData } from "@extension/src/ui/parseForUI";

let vscode = acquireVsCodeApi();

type Pending = {
  resolve: (value: any) => void;
  reject: (reason: Error) => void;
};

let postbox: Record<number, Pending> = {};

function postMan(event: { data: Answer }) {
  const pending = postbox[event.data.address];
  if (pending === undefined) return;
  delete postbox[event.data.address];

  if ("error" in event.data) pending.reject(new Error(event.data.error));
  else pending.resolve(event.data.content);
}
window.addEventListener("message", postMan);

let idk = 0;
function generateAddress(): number {
  idk += 1;
  if (idk >= Number.MAX_SAFE_INTEGER) idk = 0;
  return idk;
}

function postMessage(
  message: Omit<Query, "address">,
  resolve: Pending["resolve"],
  reject: Pending["reject"]
) {
  const address = generateAddress();
  postbox[address] = { resolve, reject };

  let timeout = 5 * 1000;
  if (
    message.type === "selectFile" ||
    message.type === "selectFolder" ||
    message.type === "openInsert" ||
    message.type === "openRemove"
  ) {
    timeout = 10 * 60 * 1000;
  }

  setTimeout(() => {
    if (!(address in postbox)) return;
    delete postbox[address];
    reject(new Error(`Request for ${message.type} timed out`));
  }, timeout);

  vscode.postMessage({ ...message, address });
}

export function getTopFiles(
  from: Date,
  to: Date,
  workspaces: string[],
  number: number
): Promise<Record<string, number>> {
  return new Promise((resolve, reject) => {
    const message: Omit<TopFilesQuery, "address"> = {
      type: "topFiles",
      from,
      to,
      workspaces,
      number,
    };
    postMessage(message, resolve, reject);
  });
}

export function getSummary(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<SummaryData> {
  return new Promise((resolve, reject) => {
    const message: Omit<SummaryQuery, "address"> = {
      type: "summary",
      from,
      to,
      workspaces,
    };
    postMessage(message, resolve, reject);
  });
}

export function getWorkspaces(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const message: Omit<WorkspacesQuery, "address"> = { type: "workspaces" };
    postMessage(message, resolve, reject);
  });
}

export function getHistogramData(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<HistogramData> {
  return new Promise((resolve, reject) => {
    const message: Omit<HistogramQuery, "address"> = {
      type: "histogram",
      from,
      to,
      workspaces,
    };
    postMessage(message, resolve, reject);
  });
}

export function selectFile(): Promise<string> {
  return new Promise((resolve, reject) => {
    const message: Omit<FileSelectQuery, "address"> = {
      type: "selectFile",
    };
    postMessage(message, resolve, reject);
  });
}

export function selectFolder(): Promise<string> {
  return new Promise((resolve, reject) => {
    const message: Omit<FolderSelectQuery, "address"> = {
      type: "selectFolder",
    };
    postMessage(message, resolve, reject);
  });
}

export function openInsert(workspace: string | undefined): Promise<InsertResult> {
  return new Promise((resolve, reject) => {
    const message: Omit<InsertDialogQuery, "address"> = {
      type: "openInsert",
      workspace,
    };
    postMessage(message, resolve, reject);
  });
}

export function openRemove(): Promise<RemoveResult> {
  return new Promise((resolve, reject) => {
    const message: Omit<RemoveDialogQuery, "address"> = {
      type: "openRemove",
    };
    postMessage(message, resolve, reject);
  });
}
