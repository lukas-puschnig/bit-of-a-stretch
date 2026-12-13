<script lang="ts" module>
  /** Green (easy) through amber to red (nothing left), for an RPE from 6 to 10. */
  const hue = (value: number) => 145 - ((Math.min(10, Math.max(6, value)) - 6) / 4) * 120

  /** For bars and dots. Lightness per theme (app.css): bright on dark, deeper on light. */
  export function rpeColor(value: number): string {
    return `oklch(var(--rpe-l) var(--rpe-c) ${hue(value)})`
  }

  /** For the RPE as text, readable on the surface in either theme. */
  export function rpeText(value: number): string {
    return `oklch(var(--rpe-text-l) var(--rpe-c) ${hue(value)})`
  }

  /** A tinted background behind `rpeText`. */
  export function rpeFill(value: number): string {
    return `color-mix(in oklab, ${rpeColor(value)} var(--rpe-fill), transparent)`
  }
</script>

<script lang="ts">
  import { t } from '../../lib/i18n/i18n.svelte'
  import { RPE_VALUES } from '../../lib/training/types'
  import { formatNumber } from '../../lib/training/workout'
  import Sheet from '../ui/Sheet.svelte'

  interface Props {
    open: boolean
    /** Set number, for the title. */
    n: number
    value: number | undefined
    onpick: (value: number | undefined) => void
  }

  let { open = $bindable(), n, value, onpick }: Props = $props()

  /** Shown while choosing; applied on every tap so nothing is lost when closing. */
  const shown = $derived(value ?? 8)

  function pick(next: number | undefined) {
    onpick(next)
  }

  function key(event: KeyboardEvent) {
    const i = RPE_VALUES.indexOf(shown as (typeof RPE_VALUES)[number])
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      pick(RPE_VALUES[Math.min(RPE_VALUES.length - 1, i + 1)])
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      pick(RPE_VALUES[Math.max(0, i - 1)])
    } else return
    event.preventDefault()
  }
</script>

<Sheet bind:open title={t('rpe.title', { n })}>
  <div class="flex flex-col items-center gap-1 text-center">
    <p
      class="text-6xl leading-none font-bold tabular-nums transition-colors"
      style:color={value === undefined ? 'var(--color-muted)' : rpeColor(shown)}
    >
      {value === undefined ? '–' : formatNumber(shown)}
    </p>
    <p class="mt-2 min-h-6 font-semibold">
      {value === undefined ? t('set.rpeNone') : t(`rpe.label.${shown * 10}` as 'rpe.label.80')}
    </p>
    <p class="min-h-5 text-sm text-muted">
      {value === undefined ? t('rpe.hint') : t(`rpe.reserve.${shown * 10}` as 'rpe.reserve.80')}
    </p>
  </div>

  <!-- A scale like a bar chart: taller and redder towards 10. -->
  <div
    class="mt-6 grid grid-cols-9 items-end gap-1.5"
    role="radiogroup"
    aria-label={t('set.rpe')}
    tabindex="-1"
    onkeydown={key}
  >
    {#each RPE_VALUES as option, i (option)}
      {@const on = value !== undefined && option <= value}
      <button
        type="button"
        role="radio"
        aria-checked={value === option}
        aria-label="RPE {formatNumber(option)}"
        tabindex={value === option || (value === undefined && i === 4) ? 0 : -1}
        class="group flex flex-col items-center gap-1.5 focus:outline-none"
        onclick={() => pick(option)}
      >
        <span
          class={[
            'w-full rounded-md transition-all group-focus-visible:ring-2 group-focus-visible:ring-accent',
            value === option && 'ring-2 ring-fg/70 ring-offset-2 ring-offset-surface',
          ]}
          style:height="{1.5 + i * 0.45}rem"
          style:background={on
            ? rpeColor(option)
            : 'color-mix(in oklab, var(--color-fg) 9%, transparent)'}
        ></span>
        <span
          class={['text-xs tabular-nums', value === option ? 'font-bold text-fg' : 'text-muted']}
          >{formatNumber(option)}</span
        >
      </button>
    {/each}
  </div>

  <div class="mt-6 flex gap-2">
    <button
      type="button"
      class="btn-secondary flex-1"
      disabled={value === undefined}
      onclick={() => pick(undefined)}
    >
      {t('rpe.clear')}
    </button>
    <button type="button" class="btn-primary flex-1" onclick={() => (open = false)}>
      {t('common.done')}
    </button>
  </div>
</Sheet>
