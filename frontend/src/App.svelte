<script lang="ts">
  import Summary from "./lib/Summary.svelte";
  import Sidebar from "./lib/Sidebar.svelte";
  import Graph from "./lib/Graph.svelte";
  import {
    getBranchStats,
    getCommitStats,
    getHeatmap,
    getSavedState,
    getSummary,
    getTagStats,
    getTopFiles,
    saveState,
  } from "./lib/backendAsker";
  import { defaultRange, parseRange } from "./lib/dateRange";
  import type { DateRange } from "./lib/dateRange";
  import type { HeatmapData, StatsData, SummaryData } from "./lib/protocol";

  const saved = getSavedState();

  let selectedRange = $state<DateRange>(
    (saved && parseRange(saved.from, saved.to)) ?? defaultRange()
  );
  let selectedWorkspaces = $state<Set<string> | undefined>(
    saved && Array.isArray(saved.workspaces)
      ? new Set(saved.workspaces)
      : undefined
  );
  let refreshToken = $state(0);

  const noWorkspaces = $derived(
    selectedWorkspaces !== undefined && selectedWorkspaces.size === 0
  );

  let summaryData = $state<Promise<SummaryData> | undefined>(undefined);
  let topFilesData = $state<Promise<Record<string, number>> | undefined>(
    undefined
  );
  let branchData = $state<Promise<StatsData> | undefined>(undefined);
  let commitData = $state<Promise<StatsData> | undefined>(undefined);
  let tagData = $state<Promise<StatsData> | undefined>(undefined);
  let heatmapData = $state<Promise<HeatmapData> | undefined>(undefined);

  $effect(() => {
    void refreshToken;
    if (selectedWorkspaces === undefined) return;
    if (selectedWorkspaces.size === 0) return;

    const from = selectedRange.from;
    const to = selectedRange.to;
    const workspaces = Array.from(selectedWorkspaces);
    topFilesData = getTopFiles(from, to, workspaces, 5);
    summaryData = getSummary(from, to, workspaces);
    branchData = getBranchStats(from, to, workspaces);
    commitData = getCommitStats(from, to, workspaces);
    tagData = getTagStats(from, to, workspaces);
    heatmapData = getHeatmap(from, to, workspaces);
  });

  $effect(() => {
    saveState({
      from: selectedRange.from.toISOString(),
      to: selectedRange.to.toISOString(),
      workspaces:
        selectedWorkspaces === undefined
          ? undefined
          : Array.from(selectedWorkspaces),
    });
  });
</script>

<main>
  {#if noWorkspaces}
    <div class="content">
      <p class="empty">No workspaces selected</p>
    </div>
  {:else}
    <div class="content">
      <Summary
        {summaryData}
        {topFilesData}
        {branchData}
        {commitData}
        {tagData}
        {heatmapData}
      >
        <Graph {selectedRange} {selectedWorkspaces} />
      </Summary>
    </div>
  {/if}

  <aside class="sidebar-pane">
    <Sidebar
      bind:selectedWorkspaces
      bind:selectedRange
      onChanged={() => (refreshToken += 1)}
    />
  </aside>
</main>

<style>
  :global(body) {
    background-color: var(--vscode-editor-background);
    color: var(--vscode-foreground);
  }

  :global(button) {
    color: var(--vscode-button-foreground);
    background-color: var(--vscode-button-background);
    border: 1px solid var(--vscode-button-border, transparent);
  }

  :global(button:hover) {
    background-color: var(--vscode-button-hoverBackground);
  }

  :global(input) {
    color: var(--vscode-input-foreground);
    background-color: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
  }

  :global(h2),
  :global(h3),
  :global(.section-heading) {
    margin: 0.4em 0 0.2em;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--vscode-foreground);
    opacity: 0.7;
  }

  :global(.stat-row) {
    display: flex;
    align-items: baseline;
    gap: 0.5em;
    min-width: 0;
    white-space: nowrap;
  }

  :global(.stat-row .stat-label) {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :global(.stat-row .stat-leader) {
    flex: 1 1 auto;
    min-width: 1em;
    align-self: center;
    border-bottom: 1px dotted var(--vscode-panel-border);
  }

  :global(.stat-row .stat-value) {
    flex: 0 0 auto;
    color: var(--vscode-descriptionForeground);
    font-variant-numeric: tabular-nums;
    letter-spacing: normal;
    text-transform: none;
  }

  main {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(240px, 1fr);
    gap: 1.5em;
    padding: 0.5em 1em 1em;
  }

  .content {
    min-width: 0;
  }

  .sidebar-pane {
    min-width: 0;
    padding-left: 1.25em;
    border-left: 1px solid var(--vscode-panel-border);
  }

  .empty {
    color: var(--vscode-descriptionForeground);
  }
</style>
