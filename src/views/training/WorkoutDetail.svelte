<script lang="ts">
  import Icon from '../../components/Icon.svelte'
  import PageLayout from '../../components/PageLayout.svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { router } from '../../lib/router.svelte'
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

  const stats = $derived(workoutStats(workout))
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

  <div class="flex flex-col gap-3">
    {#each workout.exercises as block (block.id)}
      {@const lift = training.liftById.get(block.liftId)}
      {@const tracking = lift?.tracking ?? 'weightReps'}
      <article class="card p-3">
        <h3 class="font-semibold text-accent">{lift?.name ?? t('block.unknown')}</h3>
        {#if block.notes}<p class="mt-0.5 text-xs text-muted">{block.notes}</p>{/if}
        <ol class="mt-2 flex flex-col gap-1 text-sm">
          {#each block.sets as set, i (set.id)}
            <li class="flex items-center gap-3 tabular-nums">
              <span class={['w-5 text-center text-xs font-semibold', KIND_COLOR[set.kind]]}>
                {set.kind === 'normal' ? i + 1 : t(`set.short.${set.kind}`)}
              </span>
              <span class="font-medium">{formatSet(set, tracking)}</span>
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
