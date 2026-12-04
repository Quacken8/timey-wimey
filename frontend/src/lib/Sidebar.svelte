<script lang="ts">
  import WorkspaceSelector from "./WorkspaceSelector.svelte";
  import Stepper from "./Stepper.svelte";
  import EntryEditor from "./EntryEditor.svelte";
  import type { DateRange } from "./dateRange";

  let {
    selectedWorkspaces = $bindable(),
    selectedRange = $bindable(),
    onChanged,
  }: {
    selectedWorkspaces?: Set<string>;
    selectedRange: DateRange;
    onChanged: () => void;
  } = $props();

  const firstWorkspace = $derived(
    selectedWorkspaces === undefined
      ? undefined
      : [...selectedWorkspaces][0]
  );
</script>

<div class="sidebar">
  <Stepper bind:selectedRange />
  <hr />
  <WorkspaceSelector bind:selectedWorkspaces {selectedRange} />
  <hr />
  <h3 class="section-heading">Edit data</h3>
  <EntryEditor workspace={firstWorkspace} {onChanged} />
</div>

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    gap: 0.75em;
    min-width: 0;
  }

  hr {
    width: 100%;
    margin: 0;
    border: 0;
    border-top: 1px solid var(--vscode-panel-border);
  }
</style>
