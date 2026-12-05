export type SummaryData = {
  workingMinutes: number;
  focusedMinutes: number;
};

export type HistogramData = {
  workingHours: number;
  focusedHours: number;
  label: string;
}[];

export type HeatmapPaletteColor = "red" | "yellow" | "purple";
export type HeatmapCellColor = HeatmapPaletteColor | "neutral" | "none";

export type HeatmapCell = {
  char: string;
  color: HeatmapCellColor;
};

export type HeatmapDay = {
  dayKey: string;
  totalMinutes: number;
  perWorkspace: Record<string, number>;
};

export type HeatmapTop = {
  workspace: string;
  color: HeatmapPaletteColor;
  minutes: number;
};

export type HeatmapLegendEntry = {
  workspace: string | null;
  color: HeatmapPaletteColor | "neutral";
  minutes: number;
};

export type HeatmapData = {
  monthLabel: string;
  lines: HeatmapCell[][];
  days: HeatmapDay[];
  top: HeatmapTop[];
  neutralMinutes: number;
  legend: HeatmapLegendEntry[];
  aliases: Record<string, string>;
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
