import type { DBRowSelect } from "../db/schema";
import { workspaceStats } from "../ui/workspaceStats";

let nextId = 1;

function row({
  date,
  workspace = "/repo",
  working = true,
  focused = true,
  interval = 5,
}: {
  date: number;
  workspace?: string | null;
  working?: boolean;
  focused?: boolean;
  interval?: number;
}): DBRowSelect {
  return {
    id: nextId++,
    date: new Date(date * 1000),
    interval_minutes: interval,
    working,
    window_focused: focused,
    focused_seconds: interval * 60,
    workspace,
    current_file: null,
    last_commit_hash: null,
    branch: null,
    tag: null,
  };
}

describe("workspaceStats", () => {
  it("groups by workspace and unions overlapping spans within a group", () => {
    const stats = workspaceStats([
      row({ date: 1000, workspace: "/a" }),
      row({ date: 1000, workspace: "/a" }),
      row({ date: 2000, workspace: "/a" }),
      row({ date: 3000, workspace: "/b" }),
    ]);

    expect(stats).toEqual([
      { label: "/a", minutes: 10 },
      { label: "/b", minutes: 5 },
    ]);
  });

  it("buckets rows without a workspace", () => {
    expect(workspaceStats([row({ date: 100, workspace: null })])).toEqual([
      { label: "no workspace", minutes: 5 },
    ]);
  });

  it("ignores rows that are neither working nor focused", () => {
    expect(
      workspaceStats([
        row({ date: 100, workspace: "/a", working: false, focused: false }),
        row({ date: 200, workspace: "/a" }),
      ])
    ).toEqual([{ label: "/a", minutes: 5 }]);
  });

  it("counts rows that are only focused", () => {
    expect(
      workspaceStats([
        row({ date: 100, workspace: "/a", working: false, focused: true }),
      ])
    ).toEqual([{ label: "/a", minutes: 5 }]);
  });
});
