<script lang="ts">
  import { histogram } from "thistogram";
  import type { DateRange } from "./dateRange";
  import { getHistogramData } from "./backendAsker";

  let {
    selectedRange,
    selectedWorkspaces,
    width = 0,
  }: {
    selectedRange: DateRange;
    selectedWorkspaces: Set<string> | undefined;
    width?: number;
  } = $props();

  const graphData = $derived(
    selectedWorkspaces === undefined
      ? undefined
      : getHistogramData(
          selectedRange.from,
          selectedRange.to,
          [...selectedWorkspaces]
        )
  );
</script>

<h2>Graph</h2>
<div class="graph-container">
  {#await graphData ?? Promise.resolve([]) then data}
    {#if data.length > 0}
      {@const unicodeHistogram = histogram(
        data.map((d) => [d.label, d.workingHours]),
        {
          width: width / 12,
          type: "bar",
          showValues: true,
          drawOptions: {
            histoChars: ["", ":"],
          },
          significantDigits: 2,
          headers: ["time", "hours"],
        }
      )}
      {unicodeHistogram}
    {:else}
      <p>No data</p>
    {/if}
  {/await}
</div>

<style>
  .graph-container {
    font-family: monospace;
    white-space: pre;
    overflow: hidden;
    color: var(--vscode-charts-blue, var(--vscode-foreground));
  }
</style>
