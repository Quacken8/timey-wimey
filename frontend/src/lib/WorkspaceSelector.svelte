<script lang="ts">
  import { onMount } from "svelte";
  import { getWorkspaceTotals, getWorkspaces } from "./backendAsker";
  import type { StatsData, WorkspaceList } from "./protocol";
  import type { DateRange } from "./dateRange";
  import { resolveWorkspaceAlias, workspaceBasename } from "./aliases";

  let {
    selectedWorkspaces = $bindable(),
    selectedRange,
  }: {
    selectedWorkspaces?: Set<string>;
    selectedRange: DateRange;
  } = $props();

  let workspaces = $state<Promise<WorkspaceList>>(new Promise(() => {}));
  let totals = $derived(
    getWorkspaceTotals(selectedRange.from, selectedRange.to)
  );

  const labelFor = (workspace: string, aliases: Record<string, string>) =>
    resolveWorkspaceAlias(workspace, aliases) ??
    (workspaceBasename(workspace) || workspace);

  const pad = (value: number) => String(value).padStart(2, "0");

  const formatTotal = (entries: StatsData, workspace: string): string => {
    const minutes = entries.find((entry) => entry.label === workspace)?.minutes;
    if (minutes === undefined) return "—";
    const total = Math.round(minutes);
    if (total <= 0) return "—";
    if (total < 60) return `${total}m`;
    return `${Math.floor(total / 60)}h ${pad(total % 60)}m`;
  };

  const toggle = (workspace: string) => {
    const selected = new Set(selectedWorkspaces ?? []);
    if (selected.has(workspace)) {
      selected.delete(workspace);
    } else {
      selected.add(workspace);
    }
    selectedWorkspaces = selected;
  };

  const selectAll = async () => {
    const { workspaces: ws } = await workspaces;
    selectedWorkspaces = new Set(ws);
  };

  const selectNone = () => {
    selectedWorkspaces = new Set();
  };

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
</script>

<div class="header">
  <h2>Workspaces</h2>
  <span class="actions">
    <button class="link" onclick={selectAll}>All</button>
    <span class="divider">·</span>
    <button class="link" onclick={selectNone}>None</button>
  </span>
</div>

{#await workspaces}
  <p>Loading...</p>
{:then { workspaces: ws, aliases }}
  <ul>
    {#each ws as workspace}
      <li>
        <label class="row" title={workspace}>
          <input
            type="checkbox"
            checked={selectedWorkspaces?.has(workspace)}
            onchange={() => toggle(workspace)}
          />
          <span class="box" aria-hidden="true">
            {selectedWorkspaces?.has(workspace) ? "■" : "□"}
          </span>
          <span class="name">{labelFor(workspace, aliases)}</span>
          <span class="leader" aria-hidden="true"></span>
          <span class="total">
            {#await totals}
              <span></span>
            {:then entries}
              {formatTotal(entries, workspace)}
            {:catch}
              —
            {/await}
          </span>
        </label>
      </li>
    {/each}
  </ul>
{:catch error}
  <p>Error: {error.message}</p>
{/await}

<style>
  .header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .header h2 {
    margin: 0;
  }

  .actions {
    color: var(--vscode-descriptionForeground);
  }

  .divider {
    margin: 0 0.2em;
  }

  .link {
    font: inherit;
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

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    text-wrap: nowrap;
    max-height: 14em;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.35em;
    cursor: pointer;
  }

  .row input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .row input:focus-visible + .box {
    outline: 1px solid var(--vscode-focusBorder);
  }

  .box {
    color: var(--vscode-descriptionForeground);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .leader {
    flex: 1;
    min-width: 0.75em;
    align-self: center;
    border-bottom: 1px dotted var(--vscode-panel-border);
  }

  .total {
    color: var(--vscode-descriptionForeground);
  }
</style>
