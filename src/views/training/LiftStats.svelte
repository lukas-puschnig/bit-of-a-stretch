<script lang="ts">
  import Icon from '../../components/Icon.svelte'
  import PageLayout from '../../components/PageLayout.svelte'
  import TrendChart from '../../components/training/TrendChart.svelte'
  import Segmented from '../../components/ui/Segmented.svelte'
  import { t, tc } from '../../lib/i18n/i18n.svelte'
  import { href } from '../../lib/router.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import { formatDate, formatVolume } from '../../lib/training/actions'
  import {
    bestsBefore,
    liftSessions,
    mergeBests,
    RECORD_KINDS,
    setRecords,
    type Bests,
    type RecordKind,
    type Session,
  } from '../../lib/training/stats'
  import type { Lift } from '../../lib/training/types'
  import { formatNumber, formatSeconds, formatSet } from '../../lib/training/workout'

  interface Props {
    lift: Lift
  }

  let { lift }: Props = $props()

  type Metric = RecordKind | 'volume' | 'totalReps'

  const sessions = $derived(
    liftSessions(training.workouts, lift.id, lift.tracking, training.bodyLoad),
  )
  const allTime = $derived(sessions.reduce<Bests>((b, s) => mergeBests(b, s.best), {}))
  const bestVolume = $derived(Math.max(0, ...sessions.map((s) => s.volume)))

  /** Metrics offered in the chart, by what the exercise tracks. */
  const metrics = $derived<Metric[]>(
    lift.tracking === 'weightReps'
      ? ['e1rm', 'weight', 'volume']
      : lift.tracking === 'reps'
        ? ['reps', 'totalReps']
        : RECORD_KINDS[lift.tracking],
  )
  // svelte-ignore state_referenced_locally
  let metric = $state<Metric>(metrics[0]!)

  const value = (s: Session, m: Metric): number =>
    m === 'volume' ? s.volume : m === 'totalReps' ? s.reps : (s.best[m] ?? 0)

  function formatMetric(m: Metric, v: number): string {
    if (m === 'volume') return formatVolume(v)
    if (m === 'weight' || m === 'e1rm' || m === 'setVolume')
      return `${formatNumber(Math.round(v * 10) / 10)} kg`
    if (m === 'duration') return formatSeconds(v)
    if (m === 'distance') return `${formatNumber(v)} km`
    return String(Math.round(v))
  }

  const points = $derived(
    sessions.map((s) => ({ x: s.date, y: value(s, metric) })).filter((p) => p.y > 0),
  )

  /** Newest first, with the records each set set at the time. */
  const history = $derived(
    [...sessions].reverse().map((s) => ({
      session: s,
      records: setRecords(
        s.sets,
        lift.tracking,
        bestsBefore(training.workouts, lift.id, lift.tracking, s.date),
      ),
    })),
  )

  const tiles = $derived.by(() => {
    const list: [string, string][] = RECORD_KINDS[lift.tracking]
      .filter((k) => allTime[k])
      .map((k) => [t(`record.${k}`), formatMetric(k, allTime[k]!)])
    if (bestVolume > 0) list.push([t('stats.bestSession'), formatVolume(bestVolume)])
    return list
  })

  const short = (ms: number) => formatDate(ms, { day: 'numeric', month: 'short' })
</script>

<PageLayout title={lift.name} back={{ name: 'lifts' }}>
  <header class="mb-4">
    <p class="text-sm text-muted">{t(`muscle.${lift.muscle}`)}</p>
    <h2 class="text-2xl font-bold">{lift.name}</h2>
    <p class="text-sm text-muted">{tc('count.workouts', sessions.length)}</p>
  </header>

  {#if sessions.length === 0}
    <p class="card p-6 text-center text-sm text-muted">{t('stats.none')}</p>
  {:else}
    <section class="mb-4 grid grid-cols-2 gap-2">
      {#each tiles as [label, text] (label)}
        <div class="card p-3">
          <p
            class="flex items-center gap-1 text-[11px] font-medium tracking-wide text-muted uppercase"
          >
            <Icon name="trophy" class="size-3.5 text-warning" />{label}
          </p>
          <p class="text-lg font-bold tabular-nums">{text}</p>
        </div>
      {/each}
    </section>

    {#if points.length}
      <section class="mb-6 card p-4">
        {#if metrics.length > 1}
          <Segmented
            bind:value={metric}
            label={t('stats.metric')}
            options={metrics.map((m) => ({ value: m, label: t(`stats.metric.${m}`) }))}
          />
        {/if}
        <h3 class="mt-4 mb-2 text-xs font-medium tracking-wide text-muted uppercase">
          {t(`stats.metric.${metric}`)}
        </h3>
        <TrendChart
          {points}
          label={`${lift.name}: ${t(`stats.metric.${metric}`)}`}
          format={(v) => formatMetric(metric, v)}
          formatX={short}
        />
      </section>
    {/if}

    <section>
      <h3 class="mb-3 text-xs font-medium tracking-wide text-muted uppercase">
        {t('training.history')}
      </h3>
      <ul class="flex flex-col gap-2">
        {#each history as { session, records } (session.workoutId)}
          <li class="card p-3">
            <a
              class="flex items-baseline justify-between gap-2 hover:text-accent"
              href={href({ name: 'workout-detail', id: session.workoutId })}
            >
              <span class="truncate font-medium">{session.name}</span>
              <span class="shrink-0 text-xs text-muted">
                {formatDate(session.date, { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
            </a>
            <ol class="mt-1.5 flex flex-col gap-0.5 text-sm tabular-nums">
              {#each session.sets as set, i (set.id)}
                <li class="flex items-center gap-2">
                  <span class="w-5 text-center text-xs text-muted">
                    {set.kind === 'normal' ? i + 1 : t(`set.short.${set.kind}`)}
                  </span>
                  <span>{formatSet(set, lift.tracking)}</span>
                  {#if records[i]?.length}
                    <span
                      class="inline-flex items-center gap-1 rounded-full bg-warning/15 px-1.5 text-[11px] font-medium text-warning"
                      title={records[i]!.map((k) => t(`record.${k}`)).join(', ')}
                    >
                      <Icon name="trophy" class="size-3" />PR
                    </span>
                  {/if}
                </li>
              {/each}
            </ol>
            {#if session.volume}
              <p class="mt-1.5 text-xs text-muted">
                {t('workout.volume')}: {formatVolume(session.volume)}
              </p>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</PageLayout>
