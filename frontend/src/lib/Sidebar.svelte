<script lang="ts">
  import WorkspaceSelector from "./WorkspaceSelector.svelte";
  import DateSelector, { type DateRange } from "./DateSelector.svelte";
  import EntryEditor from "./EntryEditor.svelte";

  /** @bind */
  export let selectedWorkspaces: Set<string> = new Set();

  /** @bind */
  export let selectedRange: DateRange;
</script>

<div class="sidebar">
  <DateSelector bind:selectedRange />
  <EntryEditor workspace={[...selectedWorkspaces][0]} on:changed />
  <WorkspaceSelector bind:selectedWorkspaces />
</div>
