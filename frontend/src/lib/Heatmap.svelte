<script lang="ts">
  import type { HeatmapData } from "./protocol";
  import { resolveWorkspaceAlias, workspaceBasename } from "./aliases";
  import { minutesToString } from "./format";

  let { heatmap }: { heatmap: HeatmapData } = $props();

  const labelFor = (workspace: string | null): string => {
    if (workspace === null) return "Mixed / other";
    return (
      resolveWorkspaceAlias(workspace, heatmap.aliases) ??
      (workspaceBasename(workspace) || workspace)
    );
  };
</script>

<h2>{heatmap.spanLabel}</h2>
<pre class="heatmap">{#each heatmap.lines as line, rowIndex}{#each line as cell}<span class:c-red={cell.color === "red"} class:c-yellow={cell.color === "yellow"} class:c-purple={cell.color === "purple"} class:c-neutral={cell.color === "neutral"}>{cell.char}</span>{/each}{#if rowIndex < heatmap.lines.length - 1}{"\n"}{/if}{/each}</pre>
{#if heatmap.legend.length > 0}
  <ul class="legend">
    {#each heatmap.legend as entry}
      <li class="stat-row">
        <span class="swatch" class:c-red={entry.color === "red"} class:c-yellow={entry.color === "yellow"} class:c-purple={entry.color === "purple"} class:c-neutral={entry.color === "neutral"}>{entry.color === "neutral" ? "░░" : "██"}</span>
        <span class="stat-label" title={labelFor(entry.workspace)}>{labelFor(entry.workspace)}</span>
        <span class="stat-leader" aria-hidden="true"></span>
        <span class="stat-value">{minutesToString(entry.minutes)}</span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .heatmap {
    font-family: monospace;
    line-height: 1;
    white-space: pre;
    margin: 0;
    overflow-x: auto;
    color: var(--vscode-descriptionForeground, var(--vscode-foreground));
  }

  .c-red {
    color: var(--vscode-charts-red, var(--vscode-foreground));
  }

  .c-yellow {
    color: var(--vscode-charts-yellow, var(--vscode-foreground));
  }

  .c-purple {
    color: var(--vscode-charts-purple, var(--vscode-foreground));
  }

  .c-neutral {
    color: var(--vscode-descriptionForeground, var(--vscode-foreground));
    opacity: 0.55;
  }

  .legend {
    list-style: none;
    margin: 0.3em 0 0.4em;
    padding: 0;
    max-width: 24em;
  }

  .legend li {
    padding: 0.08em 0;
  }

  .swatch {
    flex: 0 0 auto;
    font-family: monospace;
    line-height: 1;
  }
</style>
