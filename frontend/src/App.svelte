<script lang="ts">
  import Summary from "./lib/Summary.svelte";
  import Sidebar from "./lib/Sidebar.svelte";
  import type { DateRange } from "./lib/DateSelector.svelte";
  import { getSummary, getTopFiles } from "./lib/backendAsker";
  import type { SummaryData } from "@extension/src/ui/parseForUI";
  import Graph from "./lib/Graph.svelte";

  let selectedWorkspaces: Set<string>;
  let selectedRange: DateRange;

  let summaryData: Promise<SummaryData>;
  let topFilesData: Promise<Record<string, number>>;
  let requestToken = 0;
  let issuedRequests = 0;

  $: if (selectedRange && selectedWorkspaces) {
    requestToken = ++issuedRequests;
    const from = selectedRange.from.toDate();
    const to = selectedRange.to.toDate();
    const workspaces = Array.from(selectedWorkspaces);
    topFilesData = getTopFiles(from, to, workspaces, 5);
    summaryData = getSummary(from, to, workspaces);
  }

  const refresh = () => {
    if (selectedWorkspaces === undefined) return;
    selectedWorkspaces = new Set(selectedWorkspaces);
  };

  let width = 0;
</script>

<h1>Timey-wimey data!</h1>
<main>
  <div style:grid-area="summary">
    <Summary {summaryData} {topFilesData} {requestToken} />
  </div>

  <div style:grid-area="graph" bind:clientWidth={width}>
    <Graph {selectedRange} {selectedWorkspaces} {width} />
  </div>

  <div style:grid-area="sidebar">
    <Sidebar
      bind:selectedWorkspaces
      bind:selectedRange
      on:changed={refresh}
    />
  </div>
</main>

<style>
  main {
    display: grid;
    grid-template-columns: 3fr 1fr;
    grid-template-rows: auto 1fr;
    grid-template-areas:
      "summary sidebar"
      "graph sidebar";
  }
</style>
