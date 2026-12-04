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
  const columnStride = 2;
  const dimOpacity = 0.35;
  const densityChars = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
  const rowIndexes = Array.from({ length: chartRows }, (_, index) => index);

  type Cell = { char: string; dim: boolean };
  type Column = { cells: Cell[] };

  let containerWidth = $state(0);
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

  const labelEvery = (
    labels: string[],
    width: number,
    glyph: number
  ): number => {
    const maxLength = Math.max(...labels.map((label) => label.length));
    if (width <= 0 || glyph <= 0) return 1;

    const maxLabels = Math.max(
      1,
      Math.floor(width / glyph / (maxLength + 1))
    );
    return Math.max(1, Math.ceil(labels.length / maxLabels));
  };

  const buildLabelLines = (labels: string[], every: number): string[] => {
    const maxLength = Math.max(...labels.map((label) => label.length));
    const rowCount = Math.max(
      1,
      Math.ceil((maxLength + 1) / (columnStride * every))
    );
    const lines = Array.from({ length: rowCount }, () => "");
    let shown = 0;

    for (let index = 0; index < labels.length; index += every) {
      const row = shown % rowCount;
      const position = index * columnStride;
      if (lines[row].length < position) {
        lines[row] += " ".repeat(position - lines[row].length);
      }
      lines[row] += labels[index];
      shown += 1;
    }

    return lines;
  };
</script>

{#if graphData === undefined}
  <p class="placeholder">…</p>
{:else}
  {#await graphData}
    <p class="placeholder">…</p>
  {:then data}
    {@const columns = buildColumns(data)}
    {@const labels = data.map((bucket) => bucket.label)}
    {@const labelLines = buildLabelLines(
      labels,
      labelEvery(labels, containerWidth, glyphWidth)
    )}
    <div class="graph-container" bind:clientWidth={containerWidth}>
      <span class="glyph-measure" bind:this={glyphElement} aria-hidden="true">
        █
      </span>
      {#if columns.length > 0}
        <pre
          class="graph">{#each rowIndexes as rowIndex}{#each columns as column}{#if column.cells[rowIndex].dim}<span
                class="dim"
                style:opacity={dimOpacity}
              >{column.cells[rowIndex].char}</span>{:else}{column.cells[rowIndex]
                .char}{/if}{" "}{/each}{"\n"}{/each}{labelLines.join("\n")}</pre>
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

  .graph {
    margin: 0;
    font-family: monospace;
    line-height: 1.15;
    white-space: pre;
    color: var(--vscode-charts-blue, var(--vscode-foreground));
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
