<script lang="ts">
  import type { StatsData } from "./protocol";
  import { minutesToString } from "./format";

  let {
    title,
    data,
    shorten,
  }: {
    title: string;
    data?: Promise<StatsData>;
    shorten?: (label: string) => string;
  } = $props();

  const visibleData = $derived(
    data?.then((entries) =>
      entries.filter((entry) => Math.round(entry.minutes) > 0)
    )
  );
</script>

<section class="stats-section">
  <h3 class="section-heading">{title}</h3>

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
</section>

<style>
  .stats-section {
    margin: 0 0 1.4em;
  }

  .stats-section .section-heading {
    margin-top: 0;
  }

  .list {
    list-style: none;
    margin: 0.25em 0 0;
    padding: 0 0 0 1em;
    min-width: 0;
  }

  .list li {
    padding: 0.08em 0;
  }

  .placeholder {
    margin: 0.25em 0 0 1em;
    color: var(--vscode-descriptionForeground);
  }
</style>
