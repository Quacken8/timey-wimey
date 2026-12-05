<script lang="ts">
  import type { DateRange } from "./dateRange";
  import type { HistogramData } from "./protocol";
  import { getHistogramData } from "./backendAsker";

  let {
    selectedRange,
    selectedWorkspaces,
  }: {
    selectedRange: DateRange;
    selectedWorkspaces: Set<string> | undefined;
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

  const chartRows = 12;
  const columnStride = 3;
  const labelFontScale = 0.85;
  const dimOpacity = 0.35;
  const densityChars = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
  const rowIndexes = Array.from({ length: chartRows }, (_, index) => index);
  const columnPadding = " ".repeat(columnStride - 1);

  type Cell = { char: string; dim: boolean };
  type Column = { cells: Cell[] };

  let glyphWidth = $state(0);
  let glyphElement: HTMLSpanElement | undefined = $state();

  $effect(() => {
    const element = glyphElement;
    if (element === undefined) return;

    const measure = () => {
      glyphWidth = element.getBoundingClientRect().width;
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  });

  const clamp = (value: number) => Math.min(1, Math.max(0, value));

  const densityChar = (value: number) =>
    densityChars[Math.min(7, Math.max(0, Math.ceil(value * 8) - 1))];

  const buildColumns = (data: HistogramData): Column[] => {
    const maxFocused = Math.max(0, ...data.map((bucket) => bucket.focusedHours));
    if (maxFocused <= 0) return [];

    return data.map((bucket) => {
      const focused = Math.max(0, bucket.focusedHours);
      const working = Math.min(Math.max(0, bucket.workingHours), focused);
      const focusedUnits = (focused / maxFocused) * chartRows;
      const workingUnits = (working / maxFocused) * chartRows;
      const cells: Cell[] = [];

      for (let row = chartRows - 1; row >= 0; row--) {
        const workingCoverage = clamp(workingUnits - row);
        const focusedCoverage = clamp(focusedUnits - row);

        if (workingCoverage > 0) {
          cells.push({ char: densityChar(workingCoverage), dim: false });
        } else if (focusedCoverage > 0) {
          cells.push({ char: densityChar(focusedCoverage), dim: true });
        } else {
          cells.push({ char: " ", dim: false });
        }
      }

      return { cells };
    });
  };

  const cellWidth = (glyph: number) => glyph * columnStride;

  const labelColumnLeft = (index: number, glyph: number) =>
    index * cellWidth(glyph) + glyph / 2;

  const longestLabel = (labels: string[]) =>
    Math.max(...labels.map((label) => label.length));

  const labelRowHeight = (labels: string[], glyph: number) =>
    Math.ceil(
      (longestLabel(labels) + 1) * glyph * labelFontScale * Math.SQRT1_2
    ) + 10;

  const labelLeftPad = (labels: string[], glyph: number) =>
    Math.ceil(longestLabel(labels) * glyph * labelFontScale * Math.SQRT1_2);
</script>

{#if graphData === undefined}
  <p class="placeholder">…</p>
{:else}
  {#await graphData}
    <p class="placeholder">…</p>
  {:then data}
    {@const columns = buildColumns(data)}
    {@const labels = data.map((bucket) => bucket.label)}
    <div class="graph-container">
      <span class="glyph-measure" bind:this={glyphElement} aria-hidden="true">
        █
      </span>
      {#if columns.length > 0}
        <div
          class="graph-body"
          style:padding-left={`${labelLeftPad(labels, glyphWidth)}px`}
        >
          <pre
            class="graph">{#each rowIndexes as rowIndex}{#each columns as column}{#if column.cells[rowIndex].dim}<span
                  class="dim"
                  style:opacity={dimOpacity}
                >{column.cells[rowIndex].char}</span>{:else}{column.cells[rowIndex]
                  .char}{/if}{columnPadding}{/each}{"\n"}{/each}</pre>
          <div
            class="x-axis"
            style:width={`${columns.length * cellWidth(glyphWidth)}px`}
            style:height={`${labelRowHeight(labels, glyphWidth)}px`}
          >
            {#each labels as label, index}
              <span
                class="x-label"
                style:left={`${labelColumnLeft(index, glyphWidth)}px`}
                title={label}>{label}</span>
            {/each}
          </div>
        </div>
      {:else}
        <p class="placeholder">No data in this range.</p>
      {/if}
    </div>
  {:catch error}
    <p class="placeholder">
      Error: {error instanceof Error ? error.message : String(error)}
    </p>
  {/await}
{/if}

<style>
  .graph-container {
    position: relative;
    min-width: 0;
    overflow-x: auto;
  }

  .graph-body {
    width: max-content;
  }

  .graph {
    margin: 0;
    font-family: monospace;
    line-height: 1.15;
    white-space: pre;
    color: var(--vscode-charts-blue, var(--vscode-foreground));
  }

  .x-axis {
    position: relative;
  }

  .x-label {
    position: absolute;
    top: 0.3em;
    transform: translateX(-100%) rotate(-45deg);
    transform-origin: top right;
    white-space: nowrap;
    line-height: 1;
    font-family: monospace;
    font-size: 0.85em;
    color: var(--vscode-descriptionForeground);
  }

  .glyph-measure {
    position: absolute;
    visibility: hidden;
    font-family: monospace;
  }

  .placeholder {
    margin: 0;
    color: var(--vscode-descriptionForeground);
  }
</style>
