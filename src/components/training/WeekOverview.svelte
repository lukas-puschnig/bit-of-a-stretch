<script lang="ts">
  import { t, tc } from '../../lib/i18n/i18n.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import { formatDate, formatVolume, startOfDay, weekDays } from '../../lib/training/actions'
  import { slicedFill, workoutColor } from '../../lib/training/colors'
  import { workoutKeys } from '../../lib/training/stats'
  import type { Workout } from '../../lib/training/types'
  import { formatSeconds, workoutStats } from '../../lib/training/workout'
  import Icon from '../Icon.svelte'

  /**
   * This week and the one before, day by day. Each training day is a dot in
   * the colors of its workouts, split when there were two (or a combination
   * such as legs + core). The legend names the colors.
   */

  const today = startOfDay()
  const days = weekDays()
  const lastDays = weekDays(days[0]! - 3 * 864e5)

  /** The name for a template id or `name:` key. */
  function nameOf(key: string, workout: Workout): string {
    return key.startsWith('name:') ? workout.name : (training.template(key)?.name ?? workout.name)
  }

  function summarize(dayStarts: number[]) {
    const from = dayStarts[0]!
    const to = from + 7 * 864e5 + 3_600_000
    const workouts = training.workouts.filter((w) => w.startedAt >= from && w.startedAt < to)
    const stats = workouts.map((w) => workoutStats(w, undefined, training.bodyLoad))
    return {
      count: workouts.length,
      duration: stats.reduce((s, x) => s + x.duration, 0),
      volume: stats.reduce((s, x) => s + x.volume, 0),
      days: dayStarts.map((day) => {
        const own = workouts
          .filter((w) => startOfDay(w.startedAt) === day)
          .sort((a, b) => a.startedAt - b.startedAt)
        const keys = [...new Set(own.flatMap(workoutKeys))]
        const names = [...new Set(own.flatMap((w) => workoutKeys(w).map((k) => nameOf(k, w))))]
        return {
          day,
          names,
          fill: slicedFill(keys.map((k) => workoutColor(k, training.templates))),
        }
      }),
      legend: workouts.flatMap((w) => workoutKeys(w).map((key) => ({ key, name: nameOf(key, w) }))),
    }
  }

  const week = $derived(summarize(days))
  const last = $derived(summarize(lastDays))

  /** Every workout of both weeks once, in the order they first appear. */
  const legend = $derived(
    [...last.legend, ...week.legend].filter(
      (item, i, all) => all.findIndex((x) => x.key === item.key) === i,
    ),
  )

  function dayLabel(day: number, names: string[]) {
    const date = formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })
    return names.length ? `${date}: ${names.join(', ')}` : date
  }
</script>

<section class="mb-4 card p-4">
  <div class="flex items-baseline justify-between gap-3">
    <h3 class="text-xs font-medium tracking-wide text-muted uppercase">{t('training.week')}</h3>
    <p class="text-sm">
      <span class="font-semibold">{tc('count.workouts', week.count)}</span>
      <span class="text-muted">· {t('training.lastWeekCount', { count: last.count })}</span>
    </p>
  </div>

  <div class="mt-3 grid grid-cols-[auto_repeat(7,minmax(0,1fr))] items-center gap-x-1.5 gap-y-2">
    <span></span>
    {#each days as day (day)}
      <span class="text-center text-[10px] text-muted uppercase">
        {formatDate(day, { weekday: 'narrow' })}
      </span>
    {/each}

    <!-- The week before: smaller dots, for comparison. -->
    <span class="pr-1 text-[10px] text-muted">{t('training.lastWeek')}</span>
    {#each last.days as d (d.day)}
      <span
        class={['mx-auto block size-5 rounded-full', !d.fill && 'bg-tint/5']}
        style:background={d.fill}
        role="img"
        aria-label={dayLabel(d.day, d.names)}
        title={d.names.join(', ') || undefined}
      ></span>
    {/each}

    <span class="pr-1 text-[10px] font-medium text-fg">{t('training.thisWeek')}</span>
    {#each week.days as d (d.day)}
      <span
        class={[
          'mx-auto grid size-8 place-items-center rounded-full text-xs font-semibold',
          d.fill
            ? 'text-white'
            : d.day === today
              ? 'text-fg ring-2 ring-line'
              : d.day > today
                ? 'text-muted/60'
                : 'bg-tint/5 text-muted',
        ]}
        style:background={d.fill}
        role="img"
        aria-label={dayLabel(d.day, d.names)}
        title={d.names.join(', ') || undefined}
      >
        {#if d.fill}
          <Icon name="check" class="size-4 stroke-3 drop-shadow-sm" />
        {:else}
          {new Date(d.day).getDate()}
        {/if}
      </span>
    {/each}
  </div>

  {#if legend.length}
    <ul class="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
      {#each legend as item (item.key)}
        <li class="flex items-center gap-1.5">
          <span
            class="size-2.5 shrink-0 rounded-full"
            style:background={workoutColor(item.key, training.templates)}
          ></span>
          {item.name}
        </li>
      {/each}
    </ul>
  {/if}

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
