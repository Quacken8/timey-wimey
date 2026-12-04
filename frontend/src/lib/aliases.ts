export function workspaceBasename(workspace: string): string {
  const trimmed = workspace.replace(/^file:\/\//, "").replace(/[\\/]+$/, "");
  const segments = trimmed.split(/[\\/]/);
  return segments[segments.length - 1] ?? "";
}

export function resolveWorkspaceAlias(
  workspace: string,
  aliases: Record<string, string>
): string | undefined {
  const path = workspace.replace(/^file:\/\//, "").replace(/[\\/]+$/, "");
  if (path === "") {
    return undefined;
  }

  const base = workspaceBasename(path);
  let basenameAlias: string | undefined;

  for (const [key, alias] of Object.entries(aliases)) {
    const candidate = key.replace(/^file:\/\//, "").replace(/[\\/]+$/, "");
    if (candidate === path) {
      return alias;
    }
    if (candidate === base) {
      basenameAlias = alias;
    }
  }

  return basenameAlias;
}
