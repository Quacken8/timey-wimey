<script lang="ts">
  import type { SummaryData } from "./protocol";

  let {
    summaryData,
    topFilesData,
  }: {
    summaryData?: Promise<SummaryData>;
    topFilesData?: Promise<Record<string, number>>;
  } = $props();

  const data = $derived(
    summaryData && topFilesData
      ? Promise.all([summaryData, topFilesData])
      : undefined
  );

  function toHoursMinutes(minutes: number) {
    const total = Math.round(minutes);
    return `${Math.floor(total / 60)}h ${total % 60}m`;
  }
</script>

{#if data}
  {#await data then [summary, topFiles]}
    <h2>Summary</h2>
    <div>Time spent working: {toHoursMinutes(summary.focusedMinutes)}</div>
    <div>Time spent writing: {toHoursMinutes(summary.workingMinutes)}</div>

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
