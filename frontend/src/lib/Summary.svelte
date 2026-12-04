<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StatsData, SummaryData } from "./protocol";
  import { basename, minutesToString } from "./format";
  import StatsSection from "./StatsSection.svelte";

  let {
    summaryData,
    topFilesData,
    branchData,
    commitData,
    tagData,
    children,
  }: {
    summaryData?: Promise<SummaryData>;
    topFilesData?: Promise<Record<string, number>>;
    branchData?: Promise<StatsData>;
    commitData?: Promise<StatsData>;
    tagData?: Promise<StatsData>;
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

{@render children()}

<StatsSection title="By branch" data={branchData} />
<StatsSection title="By next commit" data={commitData} />
<StatsSection title="By tag" data={tagData} />
<StatsSection
  title="Top files"
  data={topFilesStats}
  total={false}
  shorten={basename}
/>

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

  .placeholder {
    color: var(--vscode-descriptionForeground);
  }
</style>
