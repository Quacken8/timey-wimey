jest.mock("vscode", () => ({}), { virtual: true });

import type { DBRowSelect } from "../db/schema";
import { formatBreakdown, todaysBreakdown } from "../ui/statusBar";

const BASE = 1_700_000_000;
let nextId = 1;

function row(
  workspace: string | null,
  start: number,
  stop: number,
  { working = true, focused = true } = {}
): DBRowSelect {
  return {
    id: nextId++,
    date: new Date(stop * 1000),
    interval_minutes: (stop - start) / 60,
    working,
    window_focused: focused,
    focused_seconds: stop - start,
    branch: null,
    workspace,
    current_file: null,
    last_commit_hash: null,
    tag: null,
  };
}

describe("todaysBreakdown", () => {
  it("groups by workspace, sorts by minutes and labels with the basename", () => {
    const breakdown = todaysBreakdown([
      row("/home/ondra/code/alpha", BASE, BASE + 3600),
      row("C:\\Users\\ondra\\beta\\", BASE, BASE + 1800),
      row(null, BASE + 1800, BASE + 2400),
    ]);

    expect(breakdown.totalMinutes).toBe(60);
    expect(breakdown.workspaces.map(({ label, minutes }) => [label, minutes])).toEqual([
      ["alpha", 60],
      ["beta", 30],
      ["no workspace", 10],
    ]);
  });

  it("unions overlapping intervals inside one workspace", () => {
    const breakdown = todaysBreakdown([
      row("alpha", BASE, BASE + 600),
      row("alpha", BASE + 300, BASE + 900),
    ]);

    expect(breakdown.totalMinutes).toBe(15);
    expect(breakdown.workspaces).toEqual([
      { workspace: "alpha", label: "alpha", minutes: 15 },
    ]);
  });

  it("returns an empty breakdown when nothing was tracked", () => {
    expect(todaysBreakdown([])).toEqual({ totalMinutes: 0, workspaces: [] });
  });

  it("ignores rows that are neither working nor focused", () => {
    const breakdown = todaysBreakdown([
      row("alpha", BASE, BASE + 600, { working: false, focused: false }),
    ]);

    expect(breakdown).toEqual({ totalMinutes: 0, workspaces: [] });
  });

  it("only includes the no workspace bucket when such rows exist", () => {
    const breakdown = todaysBreakdown([
      row("alpha", BASE, BASE + 600),
      row("beta", BASE + 600, BASE + 900),
    ]);

    expect(breakdown.workspaces.map(({ label }) => label)).toEqual([
      "alpha",
      "beta",
    ]);
  });

  it("labels a workspace with its alias", () => {
    const breakdown = todaysBreakdown(
      [row("/home/ondra/code/alpha", BASE, BASE + 600)],
      { alpha: "sonda" }
    );

    expect(breakdown.workspaces).toEqual([
      { workspace: "/home/ondra/code/alpha", label: "sonda", minutes: 10 },
    ]);
  });

  it("falls back to the basename without a matching alias", () => {
    const breakdown = todaysBreakdown(
      [row("/home/ondra/code/alpha", BASE, BASE + 600)],
      { beta: "other" }
    );

    expect(breakdown.workspaces.map(({ label }) => label)).toEqual(["alpha"]);
  });

  it("leaves the no workspace bucket untouched", () => {
    const breakdown = todaysBreakdown(
      [row(null, BASE, BASE + 600)],
      { "no workspace": "aliased" }
    );

    expect(breakdown.workspaces).toEqual([
      { workspace: "no workspace", label: "no workspace", minutes: 10 },
    ]);
  });
});

describe("formatBreakdown", () => {
  it("lists every workspace with its full path on a secondary line", () => {
    const breakdown = todaysBreakdown([
      row("/home/ondra/code/alpha", BASE, BASE + 3600),
      row("C:\\Users\\ondra\\beta", BASE, BASE + 1800),
      row(null, BASE + 1800, BASE + 2400),
    ]);

    expect(formatBreakdown(breakdown)).toBe(
      [
        "**Today by workspace** — 1h 0m",
        "",
        "- **alpha** — 1h 0m  ",
        "  `/home/ondra/code/alpha`",
        "- **beta** — 0h 30m  ",
        "  `C:\\Users\\ondra\\beta`",
        "- **no workspace** — 0h 10m",
      ].join("\n")
    );
  });

  it("shows an alias with the full path on the secondary line", () => {
    const breakdown = todaysBreakdown(
      [row("/home/ondra/code/alpha", BASE, BASE + 600)],
      { alpha: "sonda" }
    );

    expect(formatBreakdown(breakdown)).toBe(
      [
        "**Today by workspace** — 0h 10m",
        "",
        "- **sonda** — 0h 10m  ",
        "  `/home/ondra/code/alpha`",
      ].join("\n")
    );
  });

  it("keeps the tooltip short when the path is the label", () => {
    const breakdown = todaysBreakdown([row("alpha", BASE, BASE + 600)]);

    expect(formatBreakdown(breakdown)).toBe(
      "**Today by workspace** — 0h 10m\n\n- **alpha** — 0h 10m"
    );
  });

  it("says nothing was tracked on an empty day", () => {
    expect(formatBreakdown({ totalMinutes: 0, workspaces: [] })).toBe(
      "**Today by workspace** — 0h 0m\n\nNothing tracked yet today."
    );
  });
});
