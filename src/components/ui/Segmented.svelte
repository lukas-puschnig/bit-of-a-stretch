<script lang="ts" generics="T extends string | number">
  interface Props {
    value: T
    options: { value: T; label: string }[]
    label: string
    onchange?: (value: T) => void
  }

  let { value = $bindable(), options, label, onchange }: Props = $props()
</script>

<div class="flex rounded-full border border-line bg-bg p-1" role="radiogroup" aria-label={label}>
  {#each options as option (option.value)}
    <button
      type="button"
      role="radio"
      aria-checked={value === option.value}
      class={[
        'h-9 flex-1 rounded-full px-3 text-sm font-medium transition-colors',
        value === option.value ? 'bg-surface-2 text-fg shadow-sm' : 'text-muted hover:text-fg',
      ]}
      onclick={() => {
        value = option.value
        onchange?.(option.value)
      }}
    >
      {option.label}
    </button>
  {/each}
</div>
