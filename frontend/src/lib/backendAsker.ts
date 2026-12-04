import type {
  Answer,
  HeatmapData,
  HistogramData,
  InsertResult,
  Query,
  RemoveResult,
  StatsData,
  SummaryData,
  WorkspaceList,
} from "./protocol";

export type SavedState = {
  from: string;
  to: string;
  workspaces?: string[];
};

const vscode = acquireVsCodeApi<SavedState>();

export function getSavedState(): SavedState | undefined {
  const state: SavedState | null | undefined = vscode.getState();
  if (state === undefined || state === null) return undefined;
  if (typeof state.from !== "string" || typeof state.to !== "string") {
    return undefined;
  }
  return state;
}

export function saveState(state: SavedState): void {
  vscode.setState(state);
}

type Pending = {
  resolve: (value: any) => void;
  reject: (reason: Error) => void;
};

const postbox: Record<number, Pending> = {};

function postMan(event: MessageEvent<Answer>) {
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

function request<T>(message: Query): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const address = generateAddress();
    postbox[address] = { resolve, reject };

    let timeout = 5 * 1000;
    if (message.type === "openInsert" || message.type === "openRemove") {
      timeout = 10 * 60 * 1000;
    }

    setTimeout(() => {
      if (!(address in postbox)) return;
      delete postbox[address];
      reject(new Error(`Request for ${message.type} timed out`));
    }, timeout);

    vscode.postMessage({ ...message, address });
  });
}

export function getTopFiles(
  from: Date,
  to: Date,
  workspaces: string[],
  number: number
): Promise<Record<string, number>> {
  return request({ type: "topFiles", from, to, workspaces, number });
}

export function getSummary(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<SummaryData> {
  return request({ type: "summary", from, to, workspaces });
}

export function getBranchStats(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<StatsData> {
  return request({ type: "branchStats", from, to, workspaces });
}

export function getCommitStats(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<StatsData> {
  return request({ type: "commitStats", from, to, workspaces });
}

export function getTagStats(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<StatsData> {
  return request({ type: "tagStats", from, to, workspaces });
}

export function getWorkspaces(): Promise<WorkspaceList> {
  return request({ type: "workspaces" });
}

export function getWorkspaceTotals(
  from: Date,
  to: Date
): Promise<StatsData> {
  return request({ type: "workspaceTotals", from, to });
}

export function getHistogramData(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<HistogramData> {
  return request({ type: "histogram", from, to, workspaces });
}

export function getHeatmap(
  from: Date,
  to: Date,
  workspaces: string[]
): Promise<HeatmapData> {
  return request({ type: "heatmap", from, to, workspaces });
}

export function openInsert(workspace: string | undefined): Promise<InsertResult> {
  return request({ type: "openInsert", workspace });
}

export function openRemove(): Promise<RemoveResult> {
  return request({ type: "openRemove" });
}
