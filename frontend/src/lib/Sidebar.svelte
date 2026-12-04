<script lang="ts">
  import WorkspaceSelector from "./WorkspaceSelector.svelte";
  import DateSelector from "./DateSelector.svelte";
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
  <DateSelector bind:selectedRange />
  <EntryEditor workspace={firstWorkspace} {onChanged} />
  <WorkspaceSelector bind:selectedWorkspaces />
</div>
