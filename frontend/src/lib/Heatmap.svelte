<script lang="ts">
  import type { HeatmapData } from "./protocol";

  let { heatmap }: { heatmap: HeatmapData } = $props();
</script>

<h2>{heatmap.monthLabel}</h2>
<pre class="heatmap">{heatmap.lines.join("\n")}</pre>

<style>
  .heatmap {
    font-family: monospace;
    line-height: 1;
    white-space: pre;
    margin: 0;
    color: var(--vscode-charts-green, var(--vscode-foreground));
  }
</style>
