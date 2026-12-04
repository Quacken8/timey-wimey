<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { openInsert, openRemove } from "./backendAsker";

  export let workspace: string | undefined = undefined;

  const dispatch = createEventDispatcher<{ changed: null }>();

  let notice = "";
  let busy = false;

  const insert = async () => {
    busy = true;
    notice = "";
    try {
      const result = await openInsert(workspace);
      if (result.status === "inserted") {
        notice = "Entry inserted.";
        dispatch("changed", null);
      } else {
        notice = "Insert cancelled.";
      }
    } catch (err) {
      notice = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  };

  const remove = async () => {
    busy = true;
    notice = "";
    try {
      const result = await openRemove();
      if (result.status === "deleted") {
        notice =
          result.rows === undefined
            ? "Entries deleted."
            : `Deleted ${result.rows} ${
                result.rows === 1 ? "entry" : "entries"
              }.`;
        dispatch("changed", null);
      } else {
        notice = "Remove cancelled.";
      }
    } catch (err) {
      notice = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  };
</script>

<div>
  <button on:click={insert} disabled={busy}> Insert an entry... </button>
  <button on:click={remove} disabled={busy}> Remove entries... </button>
</div>
{#if notice}
  <p class="notice">{notice}</p>
{/if}

<style>
  div {
    display: flex;
    flex-direction: row;
    justify-content: space-between;
  }
  button {
    flex-shrink: 1;
  }
  .notice {
    margin: 0.25em 0 0;
    font-size: 0.9em;
    opacity: 0.75;
  }
</style>
