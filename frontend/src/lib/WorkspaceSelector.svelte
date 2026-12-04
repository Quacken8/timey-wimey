<script lang="ts">
  import { onMount } from "svelte";
  import { getWorkspaces } from "./backendAsker";
  import type { WorkspaceList } from "./protocol";
  import { resolveWorkspaceAlias, workspaceBasename } from "./aliases";

  let { selectedWorkspaces = $bindable() }: {
    selectedWorkspaces?: Set<string>;
  } = $props();

  let workspaces = $state<Promise<WorkspaceList>>(new Promise(() => {}));

  const labelFor = (workspace: string, aliases: Record<string, string>) =>
    resolveWorkspaceAlias(workspace, aliases) ??
    (workspaceBasename(workspace) || workspace);

  onMount(() => {
    workspaces = getWorkspaces();
    workspaces.then(({ workspaces: ws }) => {
      if (selectedWorkspaces === undefined) {
        selectedWorkspaces = new Set(ws);
        return;
      }
      const available = new Set(ws);
      const stale = [...selectedWorkspaces].filter(
        (workspace) => !available.has(workspace)
      );
      if (stale.length > 0) {
        selectedWorkspaces = new Set(
          [...selectedWorkspaces].filter((workspace) =>
            available.has(workspace)
          )
        );
      }
    });
  });

  const invertSelection = async () => {
    const { workspaces: ws } = await workspaces;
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
  {:then { workspaces: ws, aliases }}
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
        {labelFor(workspace, aliases)}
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
