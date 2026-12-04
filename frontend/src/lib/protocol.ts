export type SummaryData = {
  workingMinutes: number;
  focusedMinutes: number;
};

export type HistogramData = {
  workingHours: number;
  focusedHours: number;
  label: string;
}[];

export type HeatmapData = {
  monthLabel: string;
  lines: string[];
};

export type StatsData = {
  label: string;
  minutes: number;
}[];

export type WorkspaceList = {
  workspaces: string[];
  aliases: Record<string, string>;
};

export type InsertResult = { status: "inserted" } | { status: "cancelled" };

export type RemoveResult =
  | { status: "deleted"; rows: number | undefined }
  | { status: "cancelled" };

export type Query =
  | {
      type: "topFiles";
      from: Date;
      to: Date;
      workspaces: string[];
      number: number;
    }
  | { type: "summary"; from: Date; to: Date; workspaces: string[] }
  | { type: "branchStats"; from: Date; to: Date; workspaces: string[] }
  | { type: "commitStats"; from: Date; to: Date; workspaces: string[] }
  | { type: "tagStats"; from: Date; to: Date; workspaces: string[] }
  | { type: "workspaceTotals"; from: Date; to: Date }
  | { type: "workspaces" }
  | { type: "histogram"; from: Date; to: Date; workspaces: string[] }
  | { type: "heatmap"; from: Date; to: Date; workspaces: string[] }
  | { type: "openInsert"; workspace: string | undefined }
  | { type: "openRemove" };

export type Answer =
  | { address: number; content: unknown }
  | { address: number; error: string };
