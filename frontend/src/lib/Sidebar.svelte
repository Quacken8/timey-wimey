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
  <EntryEditor workspace={firstWorkspace} {onChanged} />
  <WorkspaceSelector bind:selectedWorkspaces {selectedRange} />
</div>
