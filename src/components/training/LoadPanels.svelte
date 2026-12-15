<script lang="ts">
  import { t } from '../../lib/i18n/i18n.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import {
    formatDate,
    formatVolume,
    formatVolumeShort,
    startOfWeek,
  } from '../../lib/training/actions'
  import { workoutColor } from '../../lib/training/colors'
  import { change, partSeries } from '../../lib/training/stats'
  import Icon from '../Icon.svelte'
  import TrendChart from './TrendChart.svelte'

  /**
   * Load over time, one small panel per workout: each with its own color and
   * scale, as legs and core move very different weights. All panels share the
   * time axis, so they line up. A combined workout counts towards each part.
   */

  interface Props {
    weeks: number
  }

  let { weeks }: Props = $props()

  const now = Date.now()
  const since = $derived(startOfWeek() - (weeks - 1) * 7 * 864e5)
  const series = $derived(
    partSeries(training.workouts, since, (id) => training.template(id)?.name, training.bodyLoad),
  )

  const percent = (ratio: number) =>
    `${ratio > 0 ? '+' : ratio < 0 ? '−' : '±'}${Math.abs(Math.round(ratio * 100))} %`
</script>

{#if series.length}
  <section class="mb-4 card p-4">
    <h3 class="text-xs font-medium tracking-wide text-muted uppercase">{t('stats.perWorkout')}</h3>
    <p class="mb-1 text-xs text-muted">{t('stats.perWorkoutHint', { count: weeks })}</p>
    <ul class="flex flex-col divide-y divide-line/50">
      {#each series as s (s.key)}
        {@const color = workoutColor(s.key, training.templates)}
        {@const latest = s.points.at(-1)!}
        {@const vs = change(latest.volume, s.points.at(-2)?.volume)}
        <li class="py-3 last:pb-0">
          <div class="flex items-baseline gap-2">
            <span class="size-2.5 shrink-0 self-center rounded-full" style:background={color}
            ></span>
            <span class="min-w-0 flex-1 truncate font-medium">{s.name}</span>
            <span class="shrink-0 text-sm font-semibold tabular-nums"
              >{formatVolume(latest.volume)}</span
            >
            {#if vs !== undefined}
              <span
                class={[
                  'flex shrink-0 items-center gap-0.5 text-xs tabular-nums',
                  vs >= 0 ? 'text-success' : 'text-danger',
                ]}
              >
                <Icon name={vs >= 0 ? 'trendUp' : 'trendDown'} class="size-3.5" />
                {percent(vs)}
              </span>
            {/if}
          </div>
          <TrendChart
            kind="line"
            height={92}
            {color}
            xDomain={[since, now]}
            points={s.points.map((p) => ({ x: p.date, y: p.volume }))}
            label={t('stats.perWorkoutLabel', { name: s.name })}
            format={formatVolume}
            formatAxis={formatVolumeShort}
            formatX={(ms) => formatDate(ms, { day: 'numeric', month: 'short' })}
          />
        </li>
      {/each}
    </ul>
  </section>
{/if}
