import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { DBRowSelect } from "../db/schema";
import { dateSetLength } from "./dateSetLength";

const execFileAsync = promisify(execFile);

export const UNKNOWN_COMMIT_LABEL = "uncommitted or unknown";
export const NO_BRANCH_LABEL = "no branch";
export const NO_TAG_LABEL = "no tag";

export type StatsEntry = {
  label: string;
  minutes: number;
};

export type GitRunner = (args: string[], cwd: string) => Promise<string>;

export type GitAuthor = {
  name: string | undefined;
  email: string | undefined;
};

export type GitCommit = {
  hash: string;
  parents: string[];
  timestamp: number;
  authorName: string;
  authorEmail: string;
  subject: string;
};

export type CommitLog = {
  commits: GitCommit[];
  byHash: Map<string, GitCommit>;
  children: Map<string, GitCommit[]>;
};

const fieldSeparator = "\u001f";
const logFormat = `%H${fieldSeparator}%P${fieldSeparator}%ct${fieldSeparator}%an${fieldSeparator}%ae${fieldSeparator}%s`;

export const defaultGitRunner: GitRunner = async (args, cwd) => {
  const { stdout } = await execFileAsync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  return stdout;
};

export function parseCommitLog(output: string): CommitLog {
  const commits = output
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => {
      const [hash, parents, timestamp, authorName, authorEmail, subject] =
        line.split(fieldSeparator);
      return {
        hash,
        parents: parents.split(" ").filter((parent) => parent.length > 0),
        timestamp: Number(timestamp),
        authorName,
        authorEmail,
        subject,
      };
    });

  const byHash = new Map(commits.map((commit) => [commit.hash, commit]));
  const children = new Map<string, GitCommit[]>();
  for (const commit of commits) {
    for (const parent of commit.parents) {
      children.set(parent, [...(children.get(parent) ?? []), commit]);
    }
  }
  return { commits, byHash, children };
}

function isOwnCommit(commit: GitCommit, author: GitAuthor): boolean {
  if (author.email !== undefined) {
    return commit.authorEmail === author.email;
  }
  if (author.name !== undefined) {
    return commit.authorName === author.name;
  }
  return false;
}

function earliest(commits: GitCommit[]): GitCommit | undefined {
  return [...commits].sort(
    (a, b) => a.timestamp - b.timestamp || a.hash.localeCompare(b.hash)
  )[0];
}

export function resolveNextOwnCommit(
  hash: string,
  rowDate: number,
  log: CommitLog,
  author: GitAuthor
): GitCommit | undefined {
  const commit = log.byHash.get(hash);
  if (commit !== undefined) {
    return earliest(
      (log.children.get(hash) ?? []).filter((child) =>
        isOwnCommit(child, author)
      )
    );
  }

  return earliest(
    log.commits.filter(
      (candidate) =>
        candidate.timestamp > rowDate && isOwnCommit(candidate, author)
    )
  );
}

function commitLabel(commit: GitCommit): string {
  const subject = commit.subject.trim();
  return subject === "" ? commit.hash.slice(0, 7) : subject;
}

function statsBy(
  rows: DBRowSelect[],
  labelOf: (row: DBRowSelect) => string
): StatsEntry[] {
  const groups = new Map<string, DBRowSelect[]>();
  for (const row of rows) {
    const label = labelOf(row);
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  return [...groups.entries()]
    .map(([label, groupRows]) => ({
      label,
      minutes: dateSetLength(groupRows),
    }))
    .sort((a, b) => b.minutes - a.minutes);
}

export function branchStats(rows: DBRowSelect[]): StatsEntry[] {
  return statsBy(rows, (row) => row.branch ?? NO_BRANCH_LABEL);
}

export function tagStats(rows: DBRowSelect[]): StatsEntry[] {
  return statsBy(rows, (row) => row.tag ?? NO_TAG_LABEL);
}

async function readAuthor(
  runGit: GitRunner,
  workspace: string
): Promise<GitAuthor> {
  const [name, email] = await Promise.all([
    runGit(["config", "user.name"], workspace)
      .then((value) => value.trim())
      .catch(() => ""),
    runGit(["config", "user.email"], workspace)
      .then((value) => value.trim())
      .catch(() => ""),
  ]);
  return {
    name: name === "" ? undefined : name,
    email: email === "" ? undefined : email,
  };
}

async function readCommitLog(
  runGit: GitRunner,
  workspace: string
): Promise<CommitLog | undefined> {
  try {
    const output = await runGit(
      ["log", "--all", "--date-order", `--format=${logFormat}`],
      workspace
    );
    return parseCommitLog(output);
  } catch {
    return undefined;
  }
}

type Resolution = {
  key: string;
  label: string;
};

async function resolveWorkspaceRows(
  runGit: GitRunner,
  workspace: string,
  rows: DBRowSelect[]
): Promise<(Resolution | undefined)[]> {
  const author = await readAuthor(runGit, workspace);
  if (author.name === undefined && author.email === undefined) {
    return rows.map(() => undefined);
  }
  const log = await readCommitLog(runGit, workspace);
  if (log === undefined) {
    return rows.map(() => undefined);
  }
  return rows.map((row) => {
    if (row.last_commit_hash === null) {
      return undefined;
    }
    const commit = resolveNextOwnCommit(
      row.last_commit_hash,
      row.date.getTime() / 1000,
      log,
      author
    );
    return commit === undefined
      ? undefined
      : { key: commit.hash, label: commitLabel(commit) };
  });
}

export async function commitStats(
  rows: DBRowSelect[],
  runGit: GitRunner = defaultGitRunner
): Promise<StatsEntry[]> {
  const byWorkspace = new Map<string, DBRowSelect[]>();
  const unresolved: DBRowSelect[] = [];
  for (const row of rows) {
    if (
      row.last_commit_hash === null ||
      row.workspace === null ||
      row.workspace === ""
    ) {
      unresolved.push(row);
      continue;
    }
    byWorkspace.set(row.workspace, [
      ...(byWorkspace.get(row.workspace) ?? []),
      row,
    ]);
  }

  const resolved = await Promise.all(
    [...byWorkspace.entries()].map(async ([workspace, workspaceRows]) => {
      const resolutions = await resolveWorkspaceRows(
        runGit,
        workspace,
        workspaceRows
      );
      return workspaceRows.map((row, index) => ({
        row,
        resolution: resolutions[index],
      }));
    })
  );

  const groups = new Map<string, { label: string; rows: DBRowSelect[] }>();
  const add = (key: string, label: string, row: DBRowSelect) => {
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { label, rows: [row] });
    } else {
      group.rows.push(row);
    }
  };
  for (const row of unresolved) {
    add(UNKNOWN_COMMIT_LABEL, UNKNOWN_COMMIT_LABEL, row);
  }
  for (const batch of resolved) {
    for (const { row, resolution } of batch) {
      if (resolution === undefined) {
        add(UNKNOWN_COMMIT_LABEL, UNKNOWN_COMMIT_LABEL, row);
      } else {
        add(resolution.key, resolution.label, row);
      }
    }
  }

  return [...groups.values()]
    .map((group) => ({
      label: group.label,
      minutes: dateSetLength(group.rows),
    }))
    .sort((a, b) => b.minutes - a.minutes);
}
