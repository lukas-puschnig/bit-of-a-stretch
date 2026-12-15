<script lang="ts">
  import { t } from '../../lib/i18n/i18n.svelte'
  import { href } from '../../lib/router.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import {
    formatDate,
    formatVolume,
    formatVolumeShort,
    relativeDay,
  } from '../../lib/training/actions'
  import {
    bestsBefore,
    change,
    compareWorkout,
    setBests,
    setRecords,
    type RecordKind,
  } from '../../lib/training/stats'
  import type { Workout } from '../../lib/training/types'
  import { formatNumber, formatSeconds } from '../../lib/training/workout'
  import Icon from '../Icon.svelte'
  import TrendChart from './TrendChart.svelte'

  interface Props {
    workout: Workout
  }

  let { workout }: Props = $props()

  const comparison = $derived(compareWorkout(workout, training.workouts, training.bodyLoad))
  const vsLast = $derived(change(comparison.volume, comparison.previous?.volume))
  const vsAverage = $derived(change(comparison.volume, comparison.average))

  /** New records of this workout: per exercise each kind once, with its best value. */
  const records = $derived(
    workout.exercises.flatMap((block) => {
      const lift = training.liftById.get(block.liftId)
      const tracking = lift?.tracking ?? 'weightReps'
      const prior = bestsBefore(training.workouts, block.liftId, tracking, workout.startedAt)
      const perSet = setRecords(block.sets, tracking, prior)
      // A plain local lookup, not reactive state.
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      const best = new Map<RecordKind, number>()
      perSet.forEach((kinds, i) => {
        const values = setBests(block.sets[i]!, tracking)
        for (const kind of kinds) best.set(kind, Math.max(best.get(kind) ?? 0, values[kind] ?? 0))
      })
      return [...best].map(([kind, value]) => ({
        liftId: block.liftId,
        name: lift?.name ?? t('block.unknown'),
        kind,
        value,
      }))
    }),
  )

  function formatRecord(kind: RecordKind, value: number): string {
    if (kind === 'duration') return formatSeconds(value)
    if (kind === 'distance') return `${formatNumber(value)} km`
    if (kind === 'reps') return String(value)
    return `${formatNumber(Math.round(value * 10) / 10)} kg`
  }

  const percent = (ratio: number) =>
    `${ratio > 0 ? '+' : ratio < 0 ? '−' : '±'}${Math.abs(Math.round(ratio * 100))} %`
</script>

<section class="mb-5 flex flex-col gap-3 card p-4">
  <h3 class="text-xs font-medium tracking-wide text-muted uppercase">{t('insights.title')}</h3>

  {#if comparison.volume > 0 && vsLast !== undefined && comparison.previous}
    <div class="flex items-center gap-3">
      <span
        class={[
          'grid size-11 shrink-0 place-items-center rounded-full',
          vsLast >= 0 ? 'bg-success/15 text-success' : 'bg-rose-500/15 text-danger',
        ]}
      >
        <Icon name={vsLast >= 0 ? 'trendUp' : 'trendDown'} class="size-5" />
      </span>
      <div class="min-w-0">
        <p class="font-semibold">
          <span class="tabular-nums">{percent(vsLast)}</span>
          {t('insights.vsLast', { date: relativeDay(comparison.previous.date) })}
        </p>
        <p class="text-sm text-muted tabular-nums">
          {formatVolume(comparison.volume)} · {t('insights.before', {
            volume: formatVolume(comparison.previous.volume),
          })}
        </p>
      </div>
    </div>
    <p class="text-sm text-muted">
      {#if comparison.rank === 1}
        <span class="font-medium text-success">{t('insights.best', { runs: comparison.runs })}</span
        >
      {:else}
        {t('insights.rank', { rank: comparison.rank, runs: comparison.runs })}
      {/if}
      {#if vsAverage !== undefined}
        · {t('insights.vsAverage', { percent: percent(vsAverage) })}
      {/if}
    </p>
    {#if comparison.series.length > 1}
      <TrendChart
        kind="bar"
        height={140}
        points={comparison.series.map((s) => ({ x: s.date, y: s.volume, highlight: s.current }))}
        label={t('insights.chart', { name: workout.name })}
        format={formatVolume}
        formatAxis={formatVolumeShort}
        formatX={(ms) => formatDate(ms, { day: 'numeric', month: 'short' })}
      />
    {/if}
  {:else if comparison.volume > 0}
    <p class="text-sm text-muted">{t('insights.first', { name: workout.name })}</p>
  {/if}

  {#if records.length}
    <div>
      <p class="mb-1.5 flex items-center gap-1.5 font-semibold">
        <Icon name="trophy" class="size-4 text-warning" />
        {t('insights.records', { count: records.length })}
      </p>
      <ul class="flex flex-col gap-1 text-sm">
        {#each records as record (`${record.liftId}:${record.kind}`)}
          <li>
            <a
              class="flex items-baseline justify-between gap-3 hover:text-accent"
              href={href({ name: 'lift-stats', id: record.liftId })}
            >
              <span class="min-w-0 truncate"
                >{record.name} <span class="text-muted">· {t(`record.${record.kind}`)}</span></span
              >
              <span class="shrink-0 font-semibold tabular-nums"
                >{formatRecord(record.kind, record.value)}</span
              >
            </a>
          </li>
        {/each}
      </ul>
    </div>
  {:else if comparison.previous}
    <p class="text-sm text-muted">{t('insights.noRecords')}</p>
  {/if}
</section>
