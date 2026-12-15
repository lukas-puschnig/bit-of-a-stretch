<script lang="ts">
  import Icon from '../../components/Icon.svelte'
  import PageLayout from '../../components/PageLayout.svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import WorkoutInsights from '../../components/training/WorkoutInsights.svelte'
  import { href, router } from '../../lib/router.svelte'
  import {
    bestsBefore,
    change,
    exerciseVolume,
    previousSession,
    setRecords,
  } from '../../lib/training/stats'
  import { training } from '../../lib/stores/training.svelte'
  import { beginWorkout, formatDate, formatVolume } from '../../lib/training/actions'
  import type { SetKind, Workout } from '../../lib/training/types'
  import {
    formatSeconds,
    formatSet,
    templateFromWorkout,
    workoutStats,
  } from '../../lib/training/workout'

  interface Props {
    workout: Workout
  }

  let { workout }: Props = $props()

  const stats = $derived(workoutStats(workout, undefined, training.bodyLoad))
  let message = $state<string>()

  const KIND_COLOR: Record<SetKind, string> = {
    normal: 'text-muted',
    warmup: 'text-warning',
    drop: 'text-phase-prep',
    failure: 'text-danger',
  }

  async function saveAsTemplate() {
    await training.saveTemplate(templateFromWorkout($state.snapshot(workout)))
    message = t('detail.templateSaved')
  }

  async function remove() {
    if (!confirm(t('detail.confirmDelete'))) return
    await training.deleteWorkout(workout.id)
    router.go({ name: 'training' })
  }
</script>

<PageLayout title={workout.name} back={{ name: 'training' }}>
  <header class="mb-4">
    <p class="text-sm text-muted">
      {formatDate(workout.startedAt, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })}
    </p>
    <h2 class="text-2xl font-bold">{workout.name}</h2>
  </header>

  <div class="mb-5 grid grid-cols-3 gap-2 text-center">
    {#each [[t('workout.duration'), formatSeconds(stats.duration)], [t('workout.volume'), formatVolume(stats.volume)], [t('workout.sets'), String(stats.sets)]] as [label, value] (label)}
      <div class="card p-3">
        <p class="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</p>
        <p class="text-lg font-bold tabular-nums">{value}</p>
      </div>
    {/each}
  </div>

  <WorkoutInsights {workout} />

  <div class="flex flex-col gap-3">
    {#each workout.exercises as block (block.id)}
      {@const lift = training.liftById.get(block.liftId)}
      {@const tracking = lift?.tracking ?? 'weightReps'}
      {@const records = setRecords(
        block.sets,
        tracking,
        bestsBefore(training.workouts, block.liftId, tracking, workout.startedAt),
      )}
      {@const volume = exerciseVolume(block, training.bodyLoad)}
      {@const before = previousSession(
        training.workouts,
        block.liftId,
        tracking,
        workout.startedAt,
        training.bodyLoad,
      )}
      {@const delta = change(volume, before?.volume)}
      <article class="card p-3">
        <div class="flex items-baseline justify-between gap-2">
          {#if lift}
            <a
              class="font-semibold text-accent hover:underline"
              href={href({ name: 'lift-stats', id: lift.id })}>{lift.name}</a
            >
          {:else}
            <h3 class="font-semibold text-accent">{t('block.unknown')}</h3>
          {/if}
          {#if delta !== undefined && volume > 0}
            <span
              class={[
                'inline-flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums',
                delta >= 0 ? 'text-success' : 'text-danger',
              ]}
              title={t('insights.exerciseVsLast', { volume: formatVolume(before!.volume) })}
            >
              <Icon name={delta >= 0 ? 'trendUp' : 'trendDown'} class="size-3.5" />
              {delta > 0 ? '+' : delta < 0 ? '−' : '±'}{Math.abs(Math.round(delta * 100))} %
            </span>
          {/if}
        </div>
        {#if block.notes}<p class="mt-0.5 text-xs text-muted">{block.notes}</p>{/if}
        <ol class="mt-2 flex flex-col gap-1 text-sm">
          {#each block.sets as set, i (set.id)}
            <li class="flex items-center gap-3 tabular-nums">
              <span class={['w-5 text-center text-xs font-semibold', KIND_COLOR[set.kind]]}>
                {set.kind === 'normal' ? i + 1 : t(`set.short.${set.kind}`)}
              </span>
              <span class="font-medium">{formatSet(set, tracking)}</span>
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
      </article>
    {/each}
  </div>

  {#if message}
    <p class="mt-4 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-success" role="status">
      {message}
    </p>
  {/if}

  <div class="mt-6 flex gap-2">
    <button type="button" class="btn-primary flex-1" onclick={() => beginWorkout(workout)}>
      <Icon name="repeat" class="size-4" />
      {t('detail.repeat')}
    </button>
    <button type="button" class="btn-secondary min-w-0 flex-1" onclick={saveAsTemplate}>
      {t('detail.saveTemplate')}
    </button>
    <button
      type="button"
      class="btn-danger shrink-0"
      aria-label={t('common.delete')}
      onclick={remove}
    >
      <Icon name="trash" class="size-4" />
    </button>
  </div>
</PageLayout>
