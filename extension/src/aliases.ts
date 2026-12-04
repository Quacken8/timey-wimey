export type WorkspaceAliases = Record<string, string>;

const normaliseWorkspace = (workspace: string): string =>
  workspace.replace(/^file:\/\//, "").replace(/[\\/]+$/, "");

export function workspaceBasename(workspace: string): string {
  const segments = normaliseWorkspace(workspace).split(/[\\/]/);
  return segments[segments.length - 1] ?? "";
}

export function resolveWorkspaceAlias(
  workspace: string,
  aliases: WorkspaceAliases
): string | undefined {
  const path = normaliseWorkspace(workspace);
  if (path === "") {
    return undefined;
  }

  const base = workspaceBasename(path);
  let basenameAlias: string | undefined;

  for (const [key, alias] of Object.entries(aliases)) {
    const candidate = normaliseWorkspace(key);
    if (candidate === path) {
      return alias;
    }
    if (candidate === base) {
      basenameAlias = alias;
    }
  }

  return basenameAlias;
}
