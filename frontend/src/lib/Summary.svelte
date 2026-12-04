<script lang="ts">
  import type { StatsData, SummaryData } from "./protocol";

  let {
    summaryData,
    topFilesData,
    branchData,
    commitData,
    tagData,
  }: {
    summaryData?: Promise<SummaryData>;
    topFilesData?: Promise<Record<string, number>>;
    branchData?: Promise<StatsData>;
    commitData?: Promise<StatsData>;
    tagData?: Promise<StatsData>;
  } = $props();

  const data = $derived(
    summaryData && topFilesData && branchData && commitData && tagData
      ? Promise.all([summaryData, topFilesData, branchData, commitData, tagData])
      : undefined
  );

  function toHoursMinutes(minutes: number) {
    const total = Math.round(minutes);
    return `${Math.floor(total / 60)}h ${total % 60}m`;
  }
</script>

{#if data}
  {#await data then [summary, topFiles, branches, commits, tags]}
    <h2>Summary</h2>
    <div>Time spent writing: {toHoursMinutes(summary.workingMinutes)}</div>
    <div>Time in focused window: {toHoursMinutes(summary.focusedMinutes)}</div>

    <h2>By branch</h2>
    <ul>
      {#each branches as branch}
        <li>{branch.label} ..... {toHoursMinutes(branch.minutes)}</li>
      {/each}
    </ul>

    <h2>By tag</h2>
    <ul>
      {#each tags as tag}
        <li>{tag.label} ..... {toHoursMinutes(tag.minutes)}</li>
      {/each}
    </ul>

    <h2>By next commit</h2>
    <ul>
      {#each commits as commit}
        <li>{commit.label} ..... {toHoursMinutes(commit.minutes)}</li>
      {/each}
    </ul>

    <h2>Top files</h2>
    <ul>
      {#each Object.entries(topFiles) as [file, minutes]}
        <li>
          {toHoursMinutes(minutes)} — {file}
        </li>
      {/each}
    </ul>
  {:catch error}
    <p>Error: {error}</p>
  {/await}
{/if}
