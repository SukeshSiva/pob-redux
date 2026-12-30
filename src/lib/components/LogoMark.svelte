<script lang="ts">
  let { class: cls = "" }: { class?: string } = $props();
</script>

<!-- An open gate that reads as an E, with the way out running to a passive. -->
<svg class={cls} viewBox="142 142 740 740" aria-hidden="true" focusable="false" fill="none" stroke-linecap="round">
  <path stroke="currentColor" stroke-width="126" d="M642 292A276 276 0 1 0 642 732" />
  <path stroke="var(--exile)" stroke-width="108" d="M440 512H760" />
  <circle fill="var(--exile)" cx="776" cy="512" r="104" />
</svg>

<style>
  svg {
    --exile: #ff9d3c;
  }
</style>
