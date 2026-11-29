<script lang="ts">
  import Icon from '../Icon.svelte'

  interface Props {
    checked: boolean
    size?: number
    /** CSS color when checked; defaults to the accent. */
    color?: string
    /** Dashed border, e.g. for optional steps. */
    dashed?: boolean
  }

  let { checked, size = 24, color = 'var(--color-accent)', dashed = false }: Props = $props()
</script>

<span
  class={[
    'grid shrink-0 place-items-center rounded-full border-[1.5px] transition-colors duration-150',
    checked ? 'text-white' : 'border-line text-transparent',
    dashed && !checked && 'border-dashed',
  ]}
  style:width="{size}px"
  style:height="{size}px"
  style:background={checked ? color : undefined}
  style:border-color={checked ? color : undefined}
  aria-hidden="true"
>
  <Icon name="check" class="stroke-[2.5]" />
</span>

<style>
  span :global(svg) {
    width: 62%;
    height: 62%;
  }
</style>
