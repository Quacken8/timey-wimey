<script lang="ts">
  import { openInsert, openRemove } from "./backendAsker";

  let {
    workspace = undefined,
    onChanged,
  }: {
    workspace?: string;
    onChanged: () => void;
  } = $props();

  let notice = $state("");
  let busy = $state(false);

  const insert = async () => {
    busy = true;
    notice = "";
    try {
      const result = await openInsert(workspace);
      if (result.status === "inserted") {
        notice = "Entry inserted.";
        onChanged();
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
        onChanged();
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
  <button onclick={insert} disabled={busy}> Insert an entry... </button>
  <button onclick={remove} disabled={busy}> Remove entries... </button>
</div>
{#if notice}
  <p class="notice">{notice}</p>
{/if}

<style>
  div {
    display: flex;
    flex-direction: column;
    gap: 0.4em;
  }
  button {
    width: 100%;
    text-align: left;
  }
  .notice {
    margin: 0.25em 0 0;
    font-size: 0.9em;
    opacity: 0.75;
  }
</style>
