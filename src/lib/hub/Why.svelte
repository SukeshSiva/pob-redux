<script lang="ts">
  /** Why the app suggests something, folded away until asked for. */
  let { text, open = false, ask = "Why this?" }: { text: string; open?: boolean; ask?: string } = $props();
</script>

{#if text}<details {open}><summary>{ask}</summary><p>{text}</p></details>{/if}

<style>
  details {
    min-width: 0;
    font-size: var(--fs-sm);
  }
  summary {
    display: inline-block;
    color: var(--fg-2);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
    list-style: none;
    cursor: var(--cursor-pointer, pointer);
  }
  summary:hover {
    color: var(--fg-0);
  }
  p {
    max-width: 75ch;
    margin: 4px 0 6px;
    padding-left: 10px;
    border-left: 2px solid var(--line-2);
    color: var(--fg-1);
    line-height: 1.5;
  }
</style>
