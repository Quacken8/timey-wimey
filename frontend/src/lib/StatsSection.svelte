<script lang="ts">
  import type { StatsData } from "./protocol";
  import { minutesToString } from "./format";

  let {
    title,
    data,
    total = true,
    shorten,
  }: {
    title: string;
    data?: Promise<StatsData>;
    total?: boolean;
    shorten?: (label: string) => string;
  } = $props();

  const visibleData = $derived(
    data?.then((entries) =>
      entries.filter((entry) => Math.round(entry.minutes) > 0)
    )
  );

  const sum = (entries: StatsData) =>
    entries.reduce((totalMinutes, entry) => totalMinutes + entry.minutes, 0);
</script>

<details>
  <summary class="stat-row section-heading">
    <span class="marker" aria-hidden="true">▸</span>
    <span class="stat-label">{title}</span>
    <span class="stat-leader" aria-hidden="true"></span>
    <span class="stat-value">
      {#if visibleData}
        {#await visibleData}
          …
        {:then entries}
          {entries.length} · {total ? minutesToString(sum(entries)) : "—"}
        {:catch}
          …
        {/await}
      {:else}
        …
      {/if}
    </span>
  </summary>

  {#if visibleData}
    {#await visibleData}
      <p class="placeholder">…</p>
    {:then entries}
      {#if entries.length === 0}
        <p class="placeholder">No data in this range.</p>
      {:else}
        <ul class="list">
          {#each entries as entry}
            <li class="stat-row">
              <span class="stat-label" title={entry.label}>
                {shorten ? shorten(entry.label) : entry.label}
              </span>
              <span class="stat-leader" aria-hidden="true"></span>
              <span class="stat-value">{minutesToString(entry.minutes)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    {:catch error}
      <p class="placeholder">
        Error: {error instanceof Error ? error.message : String(error)}
      </p>
    {/await}
  {:else}
    <p class="placeholder">…</p>
  {/if}
</details>

<style>
  details {
    margin: 0;
  }

  summary {
    cursor: pointer;
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  .marker {
    display: inline-block;
    flex: 0 0 1em;
  }

  details[open] .marker {
    transform: rotate(90deg);
  }

  .list {
    list-style: none;
    margin: 0.15em 0 0.45em;
    padding: 0 0 0 1em;
    min-width: 0;
  }

  .list li {
    padding: 0.08em 0;
  }

  .placeholder {
    margin: 0.2em 0 0.45em 1em;
    color: var(--vscode-descriptionForeground);
  }
</style>
