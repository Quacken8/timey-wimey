<script lang="ts">
  import { onMount } from "svelte";
  import { getWorkspaces } from "./backendAsker";

  let { selectedWorkspaces = $bindable() }: {
    selectedWorkspaces?: Set<string>;
  } = $props();

  let workspaces = $state<Promise<string[]>>(new Promise(() => {}));

  onMount(() => {
    workspaces = getWorkspaces();
    workspaces.then((ws) => {
      if (selectedWorkspaces !== undefined) return;
      selectedWorkspaces = new Set(ws);
    });
  });

  const invertSelection = async () => {
    const ws = await workspaces;
    const selected = selectedWorkspaces ?? new Set<string>();
    selectedWorkspaces = new Set(
      ws.filter((workspace) => !selected.has(workspace))
    );
  };
</script>

<h2>Workspaces</h2>
<button onclick={invertSelection}> Invert selection </button>

<ul>
  {#await workspaces}
    <li>Loading...</li>
  {:then ws}
    {#each ws as workspace}
      <li>
        <input
          type="checkbox"
          checked={selectedWorkspaces?.has(workspace)}
          onchange={() => {
            const selected = new Set(selectedWorkspaces ?? []);
            if (selected.has(workspace)) {
              selected.delete(workspace);
            } else {
              selected.add(workspace);
            }
            selectedWorkspaces = selected;
          }}
        />
        {workspace}
      </li>
    {/each}
  {:catch error}
    <li>Error: {error.message}</li>
  {/await}
</ul>

<style>
  ul {
    text-wrap: nowrap;
    overflow: hidden;
  }
</style>
