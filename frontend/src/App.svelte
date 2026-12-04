<script lang="ts">
  import Summary from "./lib/Summary.svelte";
  import Sidebar from "./lib/Sidebar.svelte";
  import Graph from "./lib/Graph.svelte";
  import {
    getBranchStats,
    getCommitStats,
    getSavedState,
    getSummary,
    getTagStats,
    getTopFiles,
    saveState,
  } from "./lib/backendAsker";
  import { defaultRange, parseRange } from "./lib/dateRange";
  import type { DateRange } from "./lib/dateRange";
  import type { StatsData, SummaryData } from "./lib/protocol";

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
  let width = $state(0);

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

<h1>Timey-wimey data!</h1>
<main>
  {#if noWorkspaces}
    <p style:grid-area="summary">No workspaces selected</p>
  {:else}
    <div style:grid-area="summary">
      <Summary
        {summaryData}
        {topFilesData}
        {branchData}
        {commitData}
        {tagData}
      />
    </div>

    <div style:grid-area="graph" bind:clientWidth={width}>
      <Graph {selectedRange} {selectedWorkspaces} {width} />
    </div>
  {/if}

  <div style:grid-area="sidebar">
    <Sidebar
      bind:selectedWorkspaces
      bind:selectedRange
      onChanged={() => (refreshToken += 1)}
    />
  </div>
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

  main {
    display: grid;
    grid-template-columns: 3fr 1fr;
    grid-template-rows: auto 1fr;
    grid-template-areas:
      "summary sidebar"
      "graph sidebar";
  }
</style>
