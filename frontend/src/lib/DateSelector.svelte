<script lang="ts">
  import {
    addDays,
    addMonths,
    formatInput,
    startOfDay,
    startOfMonth,
    startOfWeek,
  } from "./dateRange";
  import type { DateRange } from "./dateRange";

  let { selectedRange = $bindable() }: { selectedRange: DateRange } = $props();

  let fromInput = $state(formatInput(selectedRange.from));
  let toInput = $state(formatInput(selectedRange.to));

  $effect(() => {
    const from = new Date(fromInput);
    const to = new Date(toInput);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return;
    if (
      formatInput(selectedRange.from) === fromInput &&
      formatInput(selectedRange.to) === toInput
    ) {
      return;
    }
    selectedRange = { from, to };
  });

  const setRange = (from: Date, to: Date) => {
    fromInput = formatInput(from);
    toInput = formatInput(to);
  };

  const today = () => {
    const now = new Date();
    setRange(startOfDay(now), now);
  };

  const thisWeek = () => {
    const now = new Date();
    setRange(startOfWeek(now), now);
  };

  const lastWeek = () => {
    const week = startOfWeek(new Date());
    setRange(addDays(week, -7), week);
  };

  const thisMonth = () => {
    const now = new Date();
    setRange(startOfMonth(now), now);
  };

  const lastMonth = () => {
    const month = startOfMonth(new Date());
    setRange(addMonths(month, -1), month);
  };
</script>

<div class="container">
  <div class="inputs">
    <h3>From</h3>
    <input type="datetime-local" bind:value={fromInput} />

    <h3>To</h3>
    <input type="datetime-local" bind:value={toInput} />
  </div>
  <div class="buttons">
    <button onclick={today}> Today </button>
    <button onclick={thisWeek}> This Week </button>
    <button onclick={lastWeek}> Last Week </button>
    <button onclick={thisMonth}> This Month </button>
    <button onclick={lastMonth}> Last Month </button>
  </div>
</div>

<style>
  .container {
    display: flex;
    flex-direction: row;
    justify-content: space-between;
  }
  .inputs {
    display: flex;
    flex-direction: column;
  }
  .buttons {
    display: flex;
    flex-direction: column;
    align-self: flex-end;
    width: fit-content;
  }
</style>
