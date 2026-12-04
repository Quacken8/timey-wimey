import type { DBRowSelect } from "../db/schema";
import { dateSetLength } from "./dateSetLength";
import type { StatsEntry } from "./gitStats";

const NO_WORKSPACE_LABEL = "no workspace";

export function workspaceStats(rows: DBRowSelect[]): StatsEntry[] {
  const groups = new Map<string, DBRowSelect[]>();
  for (const row of rows) {
    if (!row.working && !row.window_focused) continue;
    const label = row.workspace ?? NO_WORKSPACE_LABEL;
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  return [...groups.entries()]
    .map(([label, groupRows]) => ({
      label,
      minutes: dateSetLength(groupRows),
    }))
    .sort((a, b) => b.minutes - a.minutes);
}
