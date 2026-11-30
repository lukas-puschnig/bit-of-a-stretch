<script lang="ts">
  import Icon from '../../components/Icon.svelte'
  import PageLayout from '../../components/PageLayout.svelte'
  import TrainingSettings from '../../components/training/TrainingSettings.svelte'
  import TrendChart from '../../components/training/TrendChart.svelte'
  import { weeklyVolume } from '../../lib/training/stats'
  import { t, tc } from '../../lib/i18n/i18n.svelte'
  import { href } from '../../lib/router.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import {
    beginWorkout,
    formatDate,
    formatVolume,
    formatVolumeShort,
    relativeDay,
    startOfDay,
    weekDays,
  } from '../../lib/training/actions'
  import { formatSeconds, liftNames, workoutStats } from '../../lib/training/workout'

  const HISTORY_PREVIEW = 8
  const WEEKS = 12
  let showAll = $state(false)

  const days = weekDays()
  const today = startOfDay()

  const week = $derived.by(() => {
    const workouts = training.workouts.filter((w) => w.startedAt >= days[0]!)
    const stats = workouts.map((w) => workoutStats(w))
    return {
      count: workouts.length,
      duration: stats.reduce((s, x) => s + x.duration, 0),
      volume: stats.reduce((s, x) => s + x.volume, 0),
      // Days of this week with a workout, by index Monday = 0.
      active: new Set(workouts.map((w) => days.indexOf(startOfDay(w.startedAt)))),
    }
  })

  /** When each template was last done. */
  const lastDone = $derived(
    training.workouts.reduce((map, w) => {
      if (w.templateId && !map.has(w.templateId)) map.set(w.templateId, w.startedAt)
      return map
    }, new Map<string, number>()),
  )

  const weekly = $derived(weeklyVolume(training.workouts, WEEKS))

  const history = $derived(
    showAll ? training.workouts : training.workouts.slice(0, HISTORY_PREVIEW),
  )
</script>

<PageLayout title={t('training.title')} tabs brand>
  <header class="mb-5">
    <h2 class="text-2xl leading-tight font-bold">{t('training.title')}</h2>
    <p class="text-sm text-muted">{t('training.subtitle')}</p>
  </header>

  <!-- This week at a glance. -->
  <section class="mb-4 card p-4">
    <div class="flex items-baseline justify-between">
      <h3 class="text-xs font-medium tracking-wide text-muted uppercase">{t('training.week')}</h3>
      <p class="text-sm font-semibold">{tc('count.workouts', week.count)}</p>
    </div>
    <div class="mt-3 grid grid-cols-7 gap-1.5">
      {#each days as day, i (day)}
        <div class="flex flex-col items-center gap-1">
          <span
            class={[
              'grid size-8 place-items-center rounded-full text-xs font-semibold',
              week.active.has(i)
                ? 'bg-phase-work text-white'
                : day === today
                  ? 'text-fg ring-2 ring-line'
                  : 'bg-tint/5 text-muted',
            ]}
          >
            {#if week.active.has(i)}<Icon name="check" class="size-4 stroke-3" />{:else}{new Date(
                day,
              ).getDate()}{/if}
          </span>
          <span class="text-[10px] text-muted uppercase">
            {formatDate(day, { weekday: 'narrow' })}
          </span>
        </div>
      {/each}
    </div>
    {#if week.count > 0}
      <p class="mt-3 flex gap-4 text-sm text-muted tabular-nums">
        <span class="flex items-center gap-1.5"
          ><Icon name="clock" class="size-4" />{formatSeconds(week.duration)}</span
        >
        <span class="flex items-center gap-1.5"
          ><Icon name="dumbbell" class="size-4" />{formatVolume(week.volume)}</span
        >
      </p>
    {/if}
  </section>

  {#if training.workouts.length}
    <section class="mb-4 card p-4">
      <h3 class="mb-2 text-xs font-medium tracking-wide text-muted uppercase">
        {t('stats.weekly')}
      </h3>
      <TrendChart
        kind="bar"
        height={130}
        points={weekly.map((w, i) => ({
          x: w.start,
          y: w.volume,
          highlight: i === weekly.length - 1,
        }))}
        label={t('stats.weeklyLabel', { count: WEEKS })}
        format={formatVolume}
        formatAxis={formatVolumeShort}
        formatX={(ms) => formatDate(ms, { day: 'numeric', month: 'short' })}
      />
    </section>
  {/if}

  {#if !training.active}
    <button
      type="button"
      class="mb-8 btn-primary w-full py-3.5 text-base"
      onclick={() => beginWorkout()}
    >
      <Icon name="plus" class="size-5" />
      {t('training.startEmpty')}
    </button>
  {:else}
    <a class="mb-8 btn w-full bg-success py-3.5 text-base text-bg" href={href({ name: 'workout' })}>
      <Icon name="play" filled class="size-4" />
      {t('nav.resumeWorkout')}
    </a>
  {/if}

  <section class="mb-8">
    <div class="mb-3 flex items-center justify-between">
      <h3 class="text-xs font-medium tracking-wide text-muted uppercase">
        {t('training.templates')}
      </h3>
      <a class="btn-secondary px-3 py-1.5" href={href({ name: 'edit-template' })}>
        <Icon name="plus" class="size-4" />
        {t('common.new')}
      </a>
    </div>
    {#if training.templates.length === 0}
      <p class="card p-5 text-center text-sm text-muted">{t('training.noTemplates')}</p>
    {:else}
      <ul class="grid gap-2 sm:grid-cols-2">
        {#each training.templates as template (template.id)}
          {@const last = lastDone.get(template.id)}
          <li class="flex flex-col card p-3">
            <div class="flex items-start gap-2">
              <a
                class="min-w-0 flex-1"
                href={href({ name: 'edit-template', id: template.id })}
                aria-label={t('common.edit', { name: template.name })}
              >
                <span class="block truncate font-semibold">{template.name}</span>
                <span class="mt-0.5 line-clamp-2 block text-xs text-muted">
                  {liftNames(template.exercises, training.liftById).join(', ')}
                </span>
              </a>
              <button
                type="button"
                class="grid size-10 shrink-0 place-items-center rounded-full bg-accent/15 text-accent transition-colors hover:bg-accent hover:text-white"
                aria-label="{t('template.start')}: {template.name}"
                onclick={() => beginWorkout(template)}
              >
                <Icon name="play" filled class="ml-0.5 size-4" />
              </button>
            </div>
            <p class="mt-2 text-[11px] text-muted">
              {[
                tc('count.exercises', template.exercises.length),
                last && t('training.lastDone', { date: relativeDay(last) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="mb-6">
    <h3 class="mb-3 text-xs font-medium tracking-wide text-muted uppercase">
      {t('training.history')}
    </h3>
    {#if training.workouts.length === 0}
      <p class="card p-5 text-center text-sm text-muted">{t('training.noHistory')}</p>
    {:else}
      <ul class="flex flex-col overflow-hidden card">
        {#each history as workout (workout.id)}
          {@const stats = workoutStats(workout)}
          <li class="border-b border-line/50 last:border-b-0">
            <a
              class="flex items-center gap-3 px-3 py-2.5 hover:bg-tint/5"
              href={href({ name: 'workout-detail', id: workout.id })}
            >
              <span
                class="flex w-11 shrink-0 flex-col items-center rounded-xl bg-tint/5 py-1 leading-tight"
              >
                <span class="text-[10px] font-medium text-muted uppercase">
                  {formatDate(workout.startedAt, { weekday: 'short' })}
                </span>
                <span class="text-lg font-bold tabular-nums">
                  {new Date(workout.startedAt).getDate()}
                </span>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{workout.name}</span>
                <span class="block truncate text-xs text-muted tabular-nums">
                  {formatSeconds(stats.duration)} · {tc('count.sets', stats.sets)}{stats.volume
                    ? ` · ${formatVolume(stats.volume)}`
                    : ''}
                </span>
              </span>
              <Icon name="chevron" class="size-4 shrink-0 text-muted" />
            </a>
          </li>
        {/each}
      </ul>
      {#if !showAll && training.workouts.length > HISTORY_PREVIEW}
        <button type="button" class="mt-2 btn-secondary w-full" onclick={() => (showAll = true)}>
          {t('training.showAll', { count: training.workouts.length })}
        </button>
      {/if}
    {/if}
  </section>

  <a
    class="flex items-center gap-3 card p-3 transition-colors hover:border-accent/50"
    href={href({ name: 'lifts' })}
  >
    <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-tint/5">
      <Icon name="dumbbell" class="size-5 text-muted" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block font-medium">{t('training.manageLifts')}</span>
      <span class="block truncate text-xs text-muted">
        {t('home.libraryHint', { count: training.lifts.length })}
      </span>
    </span>
    <Icon name="chevron" class="size-4 text-muted" />
  </a>

  <div class="mt-6">
    <TrainingSettings />
  </div>
</PageLayout>
