<script lang="ts">
  import { slide } from 'svelte/transition'
  import { habitColor, partialColor } from '../../lib/habits/colors'
  import type { DateKey } from '../../lib/habits/date'
  import { describeDays, describeSchedule } from '../../lib/habits/format'
  import { isDue, progress, streak, subtasksFor } from '../../lib/habits/schedule'
  import { SELF, type Habit } from '../../lib/habits/types'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import Icon from '../Icon.svelte'
  import CheckCircle from '../ui/CheckCircle.svelte'
  import ProgressRing from '../ui/ProgressRing.svelte'

  interface Props {
    habit: Habit
    day: DateKey
    onedit: (habit: Habit) => void
  }

  let { habit, day, onedit }: Props = $props()

  const log = $derived(habits.logFor(habit.id, day))
  const due = $derived(isDue(habit, day))
  const subtasks = $derived(subtasksFor(habit, day))
  const p = $derived(progress(habit, day, log))
  const complete = $derived(!!log?.complete)
  const color = $derived(habitColor(habit.color))
  /** Required steps done but optional ones open: full ring, paler. */
  const optionalOpen = $derived(p.optionalTotal - p.optionalDone)
  const ringColor = $derived(complete && optionalOpen ? partialColor(color) : color)
  const streakCount = $derived(streak(habit, habits.today, habits.logs))
  // Future days are a preview, days not due only information.
  const locked = $derived(day > habits.today || !due)
  const weekStart = $derived(habits.settings.weekStart)

  let manualOpen = $state<boolean | null>(null)
  const open = $derived(manualOpen ?? (due && !(complete && habits.settings.collapseDone)))

  const isDone = (id: string) => !!log?.done.includes(id)
</script>

<article class={['card p-4 transition-opacity', !due && 'opacity-60']}>
  <div class="flex items-center gap-3">
    {#if subtasks.length}
      <button
        type="button"
        class="shrink-0 rounded-full disabled:cursor-default"
        disabled={locked}
        aria-label={complete
          ? t('habits.card.reset', { title: habit.title })
          : t('habits.card.completeAll', { title: habit.title })}
        onclick={() => habits.setDone(habit, day, !complete)}
      >
        <ProgressRing ratio={p.ratio} size={44} stroke={4} color={ringColor}>
          {#if complete && optionalOpen}
            <span class="text-xs text-muted tabular-nums" title={t('habits.card.optionalOpen')}>
              +{optionalOpen}
            </span>
          {:else if complete}
            <CheckCircle checked size={30} {color} />
          {:else}
            <span class="text-xs text-muted tabular-nums">{p.done}/{p.total}</span>
          {/if}
        </ProgressRing>
      </button>
    {:else}
      <button
        type="button"
        class="grid size-11 shrink-0 place-items-center rounded-full disabled:cursor-default"
        disabled={locked}
        aria-label={t('habits.card.check', { title: habit.title })}
        aria-pressed={isDone(SELF)}
        onclick={() => habits.toggle(habit, day, SELF)}
      >
        <CheckCircle checked={isDone(SELF)} size={32} {color} />
      </button>
    {/if}

    <button
      type="button"
      class="min-w-0 flex-1 text-left"
      aria-expanded={open}
      onclick={() => (manualOpen = !open)}
    >
      <h3 class={['truncate font-semibold transition-colors', complete && 'text-muted']}>
        {habit.title}
      </h3>
      <p class="flex flex-wrap items-center gap-x-3 text-xs text-muted">
        {#if habit.time}
          <span class="inline-flex items-center gap-1"
            ><Icon name="clock" class="size-3.5" />{habit.time}</span
          >
        {/if}
        {#if !due}
          <span>{describeSchedule(habit.schedule, weekStart, i18n.locale)}</span>
        {/if}
        {#if streakCount > 1}
          <span class="inline-flex items-center gap-1">
            <Icon name="flame" class="size-3.5 text-warning" />{t('habits.card.streak', {
              count: streakCount,
            })}
          </span>
        {/if}
      </p>
    </button>

    <button
      type="button"
      class="icon-btn shrink-0 text-muted hover:text-fg"
      aria-label={t('common.edit', { name: habit.title })}
      onclick={() => onedit(habit)}
    >
      <Icon name="edit" class="size-[18px]" />
    </button>
    {#if subtasks.length}
      <button
        type="button"
        class="-mr-2 icon-btn shrink-0 text-muted hover:text-fg"
        aria-label={open ? t('habits.card.collapse') : t('habits.card.expand')}
        onclick={() => (manualOpen = !open)}
      >
        <Icon
          name="down"
          class={['size-5 transition-transform', open && 'rotate-180'].filter(Boolean).join(' ')}
        />
      </button>
    {/if}
  </div>

  {#if open && subtasks.length}
    <ul class="mt-3 border-t border-line/60 pt-1" transition:slide={{ duration: 200 }}>
      {#each subtasks as sub (sub.id)}
        {@const done = isDone(sub.id)}
        <li>
          <button
            type="button"
            class="flex min-h-11 w-full items-center gap-3 py-1.5 text-left disabled:cursor-default"
            disabled={locked}
            aria-pressed={done}
            onclick={() => habits.toggle(habit, day, sub.id)}
          >
            <CheckCircle checked={done} size={22} {color} dashed={sub.optional} />
            <span class={['flex-1 transition-colors', done && 'text-muted line-through']}>
              {#if sub.emoji}<span class="mr-1">{sub.emoji}</span>{/if}{sub.title}
            </span>
            <span class="flex shrink-0 items-center gap-2 text-xs text-muted">
              {#if sub.optional}<span>{t('habits.card.optional')}</span>{/if}
              {#if sub.time}
                <span class={['inline-flex items-center gap-1', sub.nag && !done && 'text-fg']}>
                  <Icon name={sub.nag ? 'bellRing' : 'clock'} class="size-3.5" />{sub.time}
                </span>
              {/if}
              {#if sub.days?.length}
                <span>{describeDays(sub.days, weekStart, i18n.locale)}</span>
              {/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if habit.notes && open}
    <p class="mt-2 text-xs whitespace-pre-line text-muted">{habit.notes}</p>
  {/if}
</article>
