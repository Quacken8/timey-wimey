import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { DBRowSelect } from "../db/schema";
import {
  branchStats,
  commitStats,
  defaultGitRunner,
  parseCommitLog,
  resolveNextOwnCommit,
  tagStats,
  UNKNOWN_COMMIT_LABEL,
} from "../ui/gitStats";
import type { GitAuthor } from "../ui/gitStats";

const separator = "\u001f";

const me: GitAuthor = { name: "Me", email: "me@example.com" };

function logLine(
  hash: string,
  parents: string,
  timestamp: number,
  name: string,
  email: string,
  subject: string
): string {
  return [hash, parents, String(timestamp), name, email, subject].join(
    separator
  );
}

function log(...lines: string[]) {
  return parseCommitLog(lines.join("\n"));
}

let nextId = 1;

function row({
  date,
  hash = null,
  branch = null,
  tag = null,
  workspace = "/repo",
  interval = 5,
}: {
  date: number;
  hash?: string | null;
  branch?: string | null;
  tag?: string | null;
  workspace?: string | null;
  interval?: number;
}): DBRowSelect {
  return {
    id: nextId++,
    date: new Date(date * 1000),
    interval_minutes: interval,
    working: true,
    window_focused: true,
    focused_seconds: interval * 60,
    workspace,
    current_file: null,
    last_commit_hash: hash,
    branch,
    tag,
  };
}

describe("resolveNextOwnCommit", () => {
  it("builds parent to children maps from the log", () => {
    const parsed = log(
      logLine("a", "", 100, "Me", "me@example.com", "A"),
      logLine("b", "a", 200, "Other", "other@example.com", "B"),
      logLine("c", "b", 300, "Me", "me@example.com", "C")
    );

    expect(parsed.byHash.get("b")?.parents).toEqual(["a"]);
    expect(parsed.children.get("a")?.map((commit) => commit.hash)).toEqual([
      "b",
    ]);
    expect(parsed.children.get("b")?.map((commit) => commit.hash)).toEqual([
      "c",
    ]);
  });

  it("picks the earliest child authored by the current user", () => {
    const parsed = log(
      logLine("a", "", 100, "Me", "me@example.com", "A"),
      logLine("b", "a", 50, "Other", "other@example.com", "B"),
      logLine("c", "a", 300, "Me", "me@example.com", "C"),
      logLine("d", "a", 200, "Me", "me@example.com", "D")
    );

    expect(resolveNextOwnCommit("a", 0, parsed, me)?.hash).toBe("d");
  });

  it("matches by email before falling back to the author name", () => {
    const parsed = log(
      logLine("a", "", 100, "Me", "me@example.com", "A"),
      logLine("b", "a", 200, "Me", "someone-else@example.com", "B"),
      logLine("c", "a", 300, "Someone", "me@example.com", "C")
    );

    expect(resolveNextOwnCommit("a", 0, parsed, me)?.hash).toBe("c");
    expect(
      resolveNextOwnCommit("a", 0, parsed, { name: "Me", email: undefined })
        ?.hash
    ).toBe("b");
  });

  it("returns undefined when the commit has no children", () => {
    const parsed = log(logLine("a", "", 100, "Me", "me@example.com", "A"));

    expect(resolveNextOwnCommit("a", 0, parsed, me)).toBeUndefined();
  });

  it("returns undefined when no child is authored by the current user", () => {
    const parsed = log(
      logLine("a", "", 100, "Me", "me@example.com", "A"),
      logLine("b", "a", 200, "Other", "other@example.com", "B")
    );

    expect(resolveNextOwnCommit("a", 0, parsed, me)).toBeUndefined();
  });

  it("falls back to the earliest later own commit for a dangling hash", () => {
    const parsed = log(
      logLine("b", "", 200, "Other", "other@example.com", "B"),
      logLine("c", "", 300, "Me", "me@example.com", "C"),
      logLine("d", "", 400, "Me", "me@example.com", "D")
    );

    expect(resolveNextOwnCommit("amended-away", 150, parsed, me)?.hash).toBe(
      "c"
    );
  });

  it("ignores own commits that predate the row in the dangling fallback", () => {
    const parsed = log(
      logLine("b", "", 100, "Me", "me@example.com", "B"),
      logLine("c", "", 300, "Me", "me@example.com", "C")
    );

    expect(resolveNextOwnCommit("amended-away", 200, parsed, me)?.hash).toBe(
      "c"
    );
    expect(
      resolveNextOwnCommit("amended-away", 350, parsed, me)
    ).toBeUndefined();
  });

  it("breaks timestamp ties deterministically by hash", () => {
    const parsed = log(
      logLine("a", "", 100, "Me", "me@example.com", "A"),
      logLine("z", "a", 200, "Me", "me@example.com", "Z"),
      logLine("b", "a", 200, "Me", "me@example.com", "B")
    );

    expect(resolveNextOwnCommit("a", 0, parsed, me)?.hash).toBe("b");
  });
});

describe("branchStats", () => {
  it("groups rows by branch and buckets missing branches", () => {
    const stats = branchStats([
      row({ date: 1000, branch: "main" }),
      row({ date: 2000, branch: "main", interval: 5 }),
      row({ date: 2000, branch: "feature" }),
      row({ date: 4000, branch: null }),
    ]);

    expect(stats).toEqual([
      { label: "main", minutes: 10 },
      { label: "feature", minutes: 5 },
      { label: "no branch", minutes: 5 },
    ]);
  });
});

describe("tagStats", () => {
  it("groups rows by tag, buckets missing tags and unions overlapping spans", () => {
    const stats = tagStats([
      row({ date: 1000, tag: "meeting" }),
      row({ date: 1000, tag: "meeting" }),
      row({ date: 1000, tag: "review" }),
      row({ date: 2000, tag: "meeting" }),
      row({ date: 3000, tag: null }),
    ]);

    expect(stats).toEqual([
      { label: "meeting", minutes: 10 },
      { label: "review", minutes: 5 },
      { label: "no tag", minutes: 5 },
    ]);
  });
});

describe("commitStats", () => {
  it("runs the git log once per workspace and buckets NULL hashes", async () => {
    const calls: string[][] = [];
    const runner = async (args: string[], cwd: string) => {
      calls.push([cwd, ...args]);
      if (args[0] === "config") {
        return args[1] === "user.email" ? "me@example.com\n" : "Me\n";
      }
      return [
        logLine("a", "", 100, "Me", "me@example.com", "Feature A"),
        logLine("b", "a", 200, "Me", "me@example.com", "Feature B"),
      ].join("\n");
    };

    const stats = await commitStats(
      [
        row({ date: 1000, hash: "a" }),
        row({ date: 2000, hash: "a" }),
        row({ date: 4000, hash: null }),
        row({ date: 6000, hash: "b" }),
      ],
      runner
    );

    expect(stats).toEqual([
      { label: UNKNOWN_COMMIT_LABEL, minutes: 10 },
      { label: "Feature B", minutes: 10 },
    ]);
    expect(calls.filter((call) => call[1] === "log")).toHaveLength(1);
    expect(calls).toHaveLength(3);
  });

  it("buckets rows without a hash without calling git", async () => {
    const runner = async () => {
      throw new Error("git should not run");
    };

    expect(
      await commitStats([row({ date: 100, hash: null })], runner)
    ).toEqual([{ label: UNKNOWN_COMMIT_LABEL, minutes: 5 }]);
  });
});

describe("commit resolution in a real repository", () => {
  const repository = fs.mkdtempSync(
    path.join(os.tmpdir(), "timey-wimey-git-")
  );

  afterAll(() => {
    fs.rmSync(repository, { recursive: true, force: true });
  });

  function git(args: string[], env?: NodeJS.ProcessEnv): string {
    return execFileSync("git", ["-C", repository, ...args], {
      encoding: "utf8",
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }

  function commit(
    message: string,
    author: { name: string; email: string },
    timestamp: number
  ): string {
    fs.writeFileSync(path.join(repository, "file.txt"), message);
    const date = new Date(timestamp * 1000).toISOString();
    const env = {
      GIT_AUTHOR_NAME: author.name,
      GIT_AUTHOR_EMAIL: author.email,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: author.name,
      GIT_COMMITTER_EMAIL: author.email,
      GIT_COMMITTER_DATE: date,
    };
    git(["add", "file.txt"], env);
    git(["commit", "-m", message], env);
    return git(["rev-parse", "HEAD"]);
  }

  it("picks the earliest own child of the recorded HEAD", async () => {
    git(["init", "-b", "main"]);
    git(["config", "user.name", "Me"]);
    git(["config", "user.email", "me@example.com"]);

    const other = { name: "Other", email: "other@example.com" };
    const mine = { name: "Me", email: "me@example.com" };

    const base = commit("Base", mine, 1_700_000_000);
    commit("Colleague", other, 1_700_000_100);

    git(["checkout", "-b", "feature", base]);
    commit("Feature work", mine, 1_700_000_300);

    git(["checkout", "-b", "hotfix", base]);
    commit("Hotfix work", mine, 1_700_000_200);

    const output = await defaultGitRunner(
      ["log", "--all", "--date-order", "--format=%H\u001f%P\u001f%ct\u001f%an\u001f%ae\u001f%s"],
      repository
    );
    const parsed = parseCommitLog(output);

    expect(resolveNextOwnCommit(base, 0, parsed, me)?.subject).toBe(
      "Hotfix work"
    );

    const stats = await commitStats(
      [row({ date: 1_699_999_900, hash: base, workspace: repository })],
      defaultGitRunner
    );
    expect(stats).toEqual([{ label: "Hotfix work", minutes: 5 }]);
  });
});
