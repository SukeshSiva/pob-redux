<script lang="ts">
  import { STEP_KEY, type StepNote } from "./step-note";

  const read = (): StepNote | null => JSON.parse(localStorage.getItem(STEP_KEY) ?? "null");
  let note = $state.raw(read());
  const later = (level: number) => note?.level != null && level > note.level;
</script>

<svelte:window onstorage={(e) => e.key === STEP_KEY && (note = read())} />

<div class="next">
  {#if !note?.plan}<p class="dim">Open a build of your own in the main window to see what to do next.</p>
  {:else if !note.steps.length}<p>You have everything in {note.plan}.</p>
  {:else}
    <p class="now">{note.steps[0]!.text}{#if later(note.steps[0]!.level)}<small>at level {note.steps[0]!.level}</small>{/if}</p>
    <ol>{#each note.steps.slice(1) as s, i (i)}<li>{s.text}{#if later(s.level)}<small>at level {s.level}</small>{/if}</li>{/each}</ol>
    <small>{note.left} {note.left === 1 ? "thing" : "things"} left for {note.plan}</small>
  {/if}
  {#if note?.check}
    <div class="check"><b class={note.check.verdict}>{note.check.says}</b> <span>{note.check.name}</span><small>{[note.check.text, note.check.fit].filter(Boolean).join(". ")}</small></div>
  {/if}
</div>

<style>
  .next {
    padding: 10px 12px;
    font-size: var(--fs-sm);
  }
  p,
  ol {
    margin: 0;
  }
  ol {
    margin: 6px 0;
    padding: 0;
    color: var(--fg-2);
    list-style: none;
    line-height: 1.6;
  }
  .now {
    color: #4aa8ff;
    font-size: var(--fs-lg);
    font-weight: 600;
  }
  small {
    margin-left: 8px;
    color: var(--fg-3);
    font-size: var(--fs-xs);
    font-weight: 400;
  }
  .next > small {
    margin-left: 0;
  }
  .check {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--line-1);
  }
  .check small {
    display: block;
    margin: 2px 0 0;
  }
  .better {
    color: var(--ok);
  }
  .even {
    color: var(--warn);
  }
  .worse {
    color: var(--bad);
  }
</style>
