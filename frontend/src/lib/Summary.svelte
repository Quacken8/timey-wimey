<script lang="ts">
  import type { SummaryData } from "@extension/src/ui/parseForUI";

  export let summaryData: Promise<SummaryData> = new Promise(() => {});
  export let topFilesData: Promise<Record<string, number>> = new Promise(
    () => {}
  );
  export let requestToken = 0;

  let summary: SummaryData;
  let topFiles: Record<string, number>;
  let error: Error | undefined;
  let latestToken = 0;

  $: if (summaryData && topFilesData) {
    const token = requestToken;
    latestToken = token;
    Promise.all([summaryData, topFilesData]).then(
      ([summaryRes, topFilesRes]) => {
        if (token !== latestToken) return;
        summary = summaryRes;
        topFiles = topFilesRes;
        error = undefined;
      },
      (err) => {
        if (token !== latestToken) return;
        error = err;
      }
    );
  }

  function toHoursMinutes(minutes: number) {
    const total = Math.round(minutes);
    return `${Math.floor(total / 60)}h ${total % 60}m`;
  }
</script>

{#if error}
  <p>Error: {error}</p>
{:else}
  {#if summary}
    <h2>Summary</h2>
    <div>Time spent working: {toHoursMinutes(summary.focusedMinutes)}</div>
    <div>Time spent writing: {toHoursMinutes(summary.workingMinutes)}</div>
  {/if}

  {#if topFiles}
    <h2>Top files</h2>
    <ul>
      {#each Object.entries(topFiles) as [file, minutes]}
        <li>
          {toHoursMinutes(minutes)} — {file}
        </li>
      {/each}
    </ul>
  {/if}
{/if}
