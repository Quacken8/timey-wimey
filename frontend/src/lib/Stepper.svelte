<script lang="ts">
  import { onMount } from "svelte";
  import {
    formatInput,
    formatRangeReadout,
    matchesGranularity,
    matchPreset,
    periodLabel,
    periodRange,
    startOfPeriod,
    stepPeriod,
  } from "./dateRange";
  import type { DateRange, Granularity } from "./dateRange";

  let { selectedRange = $bindable() }: { selectedRange: DateRange } = $props();

  const granularities: { value: Granularity; label: string }[] = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];

  const restored = matchPreset(selectedRange);

  let granularity = $state<Granularity>(restored?.granularity ?? "month");
  let anchor = $state<Date>(
    restored?.anchor ?? startOfPeriod(selectedRange.from, "month")
  );
  let presetActive = $state(restored !== undefined);
  let customOpen = $state(restored === undefined);
  let fromInput = $state(formatInput(selectedRange.from));
  let toInput = $state(formatInput(selectedRange.to));
  let invalid = $state(false);

  const customActive = $derived(
    !presetActive || !matchesGranularity(selectedRange, granularity)
  );

  const canStepForward = $derived(
    startOfPeriod(anchor, granularity).getTime() <
      startOfPeriod(new Date(), granularity).getTime()
  );

  const isCurrentPeriod = (date: Date) =>
    startOfPeriod(date, granularity).getTime() ===
    startOfPeriod(new Date(), granularity).getTime();

  const commitPeriod = (nextAnchor: Date, nextGranularity: Granularity) => {
    const now = new Date();
    const bounded =
      startOfPeriod(nextAnchor, nextGranularity).getTime() >
      startOfPeriod(now, nextGranularity).getTime()
        ? now
        : nextAnchor;
    anchor = bounded;
    granularity = nextGranularity;
    presetActive = true;
    customOpen = false;
    const range = periodRange(bounded, nextGranularity, now);
    fromInput = formatInput(range.from);
    toInput = formatInput(range.to);
    invalid = false;
    selectedRange = range;
  };

  const step = (direction: number) => {
    if (direction > 0 && !canStepForward) return;
    commitPeriod(stepPeriod(anchor, granularity, direction), granularity);
  };

  const goToday = () => {
    commitPeriod(new Date(), granularity);
  };

  const chooseGranularity = (next: Granularity) => {
    if (next === granularity) return;
    const moment =
      presetActive && isCurrentPeriod(anchor)
        ? new Date()
        : selectedRange.from;
    commitPeriod(moment, next);
  };

  const toggleCustom = () => {
    customOpen = !customOpen;
    if (!customOpen) return;
    fromInput = formatInput(selectedRange.from);
    toInput = formatInput(selectedRange.to);
    invalid = false;
  };

  const fillNow = () => {
    toInput = formatInput(new Date());
  };

  const applyCustom = () => {
    const from = new Date(fromInput);
    const to = new Date(toInput);
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      from.getTime() > to.getTime()
    ) {
      invalid = true;
      return;
    }
    invalid = false;
    presetActive = false;
    anchor = startOfPeriod(from, granularity);
    selectedRange = { from, to };
    customOpen = false;
  };

  const onCustomKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") applyCustom();
  };

  $effect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      if (!presetActive || !isCurrentPeriod(anchor)) return;
      selectedRange = periodRange(anchor, granularity, new Date());
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  });

  onMount(() => {
    if (!presetActive || !isCurrentPeriod(anchor)) return;
    selectedRange = periodRange(anchor, granularity, new Date());
  });
</script>

<div class="stepper">
  <div class="granularity">
    <span class="caption">Range</span>
    <div class="segments" role="group" aria-label="Range granularity">
      {#each granularities as option}
        <button
          class:active={granularity === option.value}
          aria-pressed={granularity === option.value}
          onclick={() => chooseGranularity(option.value)}
        >
          {option.label}
        </button>
      {/each}
    </div>
  </div>

  <div class="period">
    <button class="arrow" aria-label="Previous period" onclick={() => step(-1)}>
      ‹
    </button>
    <span class="period-label">{periodLabel(anchor, granularity)}</span>
    <button
      class="arrow"
      aria-label="Next period"
      disabled={!canStepForward}
      onclick={() => step(1)}
    >
      ›
    </button>
    <button class="today" onclick={goToday}>Today</button>
  </div>

  <div class="readout">{formatRangeReadout(selectedRange)}</div>

  <button
    class="link custom-toggle"
    class:active={customActive}
    aria-expanded={customOpen}
    onclick={toggleCustom}
  >
    Custom…
  </button>

  {#if customOpen}
    <div class="custom">
      <label>
        From
        <input
          type="datetime-local"
          bind:value={fromInput}
          onkeydown={onCustomKeydown}
        />
      </label>
      <label>
        To
        <input
          type="datetime-local"
          bind:value={toInput}
          onkeydown={onCustomKeydown}
        />
        <button class="link" onclick={fillNow}>now</button>
      </label>
      <button onclick={applyCustom}>Apply</button>
      {#if invalid}
        <span class="invalid">Invalid range</span>
      {/if}
    </div>
  {/if}
</div>

<style>
  .stepper {
    display: flex;
    flex-direction: column;
    gap: 0.35em;
    white-space: nowrap;
  }

  .granularity,
  .period {
    display: flex;
    align-items: center;
    gap: 0.4em;
  }

  .caption {
    color: var(--vscode-descriptionForeground);
    width: 3.5em;
  }

  .segments {
    display: flex;
  }

  .segments button {
    font: inherit;
    padding: 0 0.4em;
    background: transparent;
    color: var(--vscode-foreground);
    border: 1px solid var(--vscode-panel-border);
    border-radius: 0;
  }

  .segments button.active {
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border-color: var(--vscode-button-background);
  }

  .period-label {
    min-width: 10em;
  }

  .arrow,
  .today {
    font: inherit;
    padding: 0 0.45em;
    border-radius: 0;
  }

  .arrow:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .readout {
    color: var(--vscode-descriptionForeground);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .link {
    font: inherit;
    align-self: flex-start;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--vscode-textLink-foreground);
    cursor: pointer;
  }

  .link:hover {
    background: transparent;
    color: var(--vscode-textLink-activeForeground);
    text-decoration: underline;
  }

  .custom-toggle.active {
    color: var(--vscode-foreground);
    text-decoration: underline;
  }

  .custom {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35em;
  }

  .custom label {
    display: flex;
    align-items: center;
    gap: 0.4em;
  }

  .custom input {
    font: inherit;
    padding: 0 0.2em;
  }

  .invalid {
    color: var(--vscode-errorForeground);
  }
</style>
