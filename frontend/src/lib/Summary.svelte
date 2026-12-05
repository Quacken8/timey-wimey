<script lang="ts">
  import type { Snippet } from "svelte";
  import Heatmap from "./Heatmap.svelte";
  import type { HeatmapData, StatsData, SummaryData } from "./protocol";
  import { basename, minutesToString } from "./format";
  import StatsSection from "./StatsSection.svelte";

  let {
    summaryData,
    topFilesData,
    branchData,
    commitData,
    heatmapData,
    children,
  }: {
    summaryData?: Promise<SummaryData>;
    topFilesData?: Promise<Record<string, number>>;
    branchData?: Promise<StatsData>;
    commitData?: Promise<StatsData>;
    heatmapData?: Promise<HeatmapData>;
    children: Snippet;
  } = $props();

  const topFilesStats = $derived(
    topFilesData?.then((files) =>
      Object.entries(files).map(([label, minutes]) => ({ label, minutes }))
    )
  );
</script>

{#if summaryData}
  {#await summaryData}
    <p class="headline placeholder">…</p>
  {:then summary}
    <p class="headline">
      <span class="headline-label">Writing</span>
      <span class="headline-value">
        {minutesToString(summary.workingMinutes)}
      </span>
      <span class="headline-sep">·</span>
      <span class="headline-label">Focused</span>
      <span class="headline-value">
        {minutesToString(summary.focusedMinutes)}
      </span>
    </p>
  {:catch error}
    <p class="headline">
      Error: {error instanceof Error ? error.message : String(error)}
    </p>
  {/await}
{:else}
  <p class="headline placeholder">…</p>
{/if}

<div class="graph-block">{@render children()}</div>

<StatsSection title="By branch" data={branchData} />
<StatsSection
  title="Top files"
  data={topFilesStats}
  shorten={basename}
/>
<StatsSection title="By next commit" data={commitData} />

<section class="heatmap-section">
  <h3 class="section-heading">Heatmap</h3>
  {#if heatmapData}
    {#await heatmapData}
      <p class="placeholder">…</p>
    {:then heatmap}
      <Heatmap {heatmap} />
    {:catch error}
      <p class="placeholder">
        Error: {error instanceof Error ? error.message : String(error)}
      </p>
    {/await}
  {:else}
    <p class="placeholder">…</p>
  {/if}
</section>

<style>
  .headline {
    margin: 0 0 0.35em;
    font-size: 1.35em;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .headline-label,
  .headline-sep {
    color: var(--vscode-descriptionForeground);
  }

  .headline-value {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .headline-sep {
    margin: 0 0.15em;
  }

  .graph-block {
    margin: 0 0 1.4em;
  }

  .heatmap-section {
    margin: 0 0 1.4em;
  }

  .heatmap-section .section-heading {
    margin-top: 0;
  }

  .placeholder {
    color: var(--vscode-descriptionForeground);
    margin: 0.25em 0 0 1em;
  }
</style>
