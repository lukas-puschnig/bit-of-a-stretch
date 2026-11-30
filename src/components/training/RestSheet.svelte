<script lang="ts">
  import { t } from '../../lib/i18n/i18n.svelte'
  import { library } from '../../lib/stores/library.svelte'
  import { REST_OPTIONS } from '../../lib/training/types'
  import { formatSeconds } from '../../lib/training/workout'
  import Icon from '../Icon.svelte'
  import Sheet from '../ui/Sheet.svelte'

  interface Props {
    open: boolean
    name: string
    /** Seconds; undefined uses the default, 0 is off. */
    value: number | undefined
    onpick: (value: number | undefined) => void
  }

  let { open = $bindable(), name, value, onpick }: Props = $props()

  const STEP = 15
  const MAX = 15 * 60
  const fallback = $derived(library.settings.restDefault)
  const seconds = $derived(value ?? fallback)

  function step(by: number) {
    onpick(Math.min(MAX, Math.max(0, seconds + by)))
  }
</script>

<Sheet bind:open title={t('rest.sheetTitle', { name })}>
  <div class="flex items-center justify-center gap-4">
    <button
      type="button"
      class="grid size-14 place-items-center rounded-full bg-tint/6 hover:bg-tint/10 disabled:opacity-40"
      aria-label={t('rest.less')}
      disabled={seconds <= 0}
      onclick={() => step(-STEP)}
    >
      <Icon name="minus" class="size-6" />
    </button>
    <div class="w-36 text-center">
      <p class="text-5xl font-bold tabular-nums">
        {seconds > 0 ? formatSeconds(seconds) : '0:00'}
      </p>
      <p class="mt-1 text-sm text-muted">
        {value === undefined
          ? t('rest.usesDefault')
          : seconds > 0
            ? t('rest.perSet')
            : t('rest.off')}
      </p>
    </div>
    <button
      type="button"
      class="grid size-14 place-items-center rounded-full bg-tint/6 hover:bg-tint/10 disabled:opacity-40"
      aria-label={t('rest.more')}
      disabled={seconds >= MAX}
      onclick={() => step(STEP)}
    >
      <Icon name="plus" class="size-6" />
    </button>
  </div>

  <div class="mt-6 flex flex-wrap justify-center gap-1.5">
    {#each REST_OPTIONS as option (option)}
      <button
        type="button"
        class={[
          'h-9 rounded-full px-3.5 text-sm font-medium tabular-nums transition-colors',
          value === option ? 'bg-accent text-white' : 'bg-tint/6 text-muted hover:text-fg',
        ]}
        aria-pressed={value === option}
        onclick={() => onpick(option)}>{formatSeconds(option)}</button
      >
    {/each}
  </div>

  <div class="mt-6 grid grid-cols-2 gap-2">
    <button
      type="button"
      class={['btn-secondary', value === undefined && 'ring-2 ring-accent']}
      onclick={() => onpick(undefined)}
    >
      {t('rest.default', { time: fallback > 0 ? formatSeconds(fallback) : t('rest.off') })}
    </button>
    <button
      type="button"
      class={['btn-secondary', value === 0 && 'ring-2 ring-accent']}
      onclick={() => onpick(0)}
    >
      {t('rest.off')}
    </button>
  </div>
  <p class="mt-4 text-center text-xs text-muted">{t('rest.remembered')}</p>
  <button type="button" class="mt-4 btn-primary w-full" onclick={() => (open = false)}>
    {t('common.done')}
  </button>
</Sheet>
