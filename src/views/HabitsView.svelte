<script lang="ts">
  import GymBagCard from '../components/habits/GymBagCard.svelte'
  import HabitCard from '../components/habits/HabitCard.svelte'
  import HabitEditor from '../components/habits/HabitEditor.svelte'
  import TodoSection from '../components/habits/TodoSection.svelte'
  import WeekStrip from '../components/habits/WeekStrip.svelte'
  import Icon from '../components/Icon.svelte'
  import PageLayout from '../components/PageLayout.svelte'
  import { addDays, formatLongDate } from '../lib/habits/date'
  import { GYM_BAG_ID } from '../lib/habits/gymbag'
  import { isDue } from '../lib/habits/schedule'
  import type { Habit } from '../lib/habits/types'
  import { i18n, t } from '../lib/i18n/i18n.svelte'
  import { href } from '../lib/router.svelte'
  import { habits } from '../lib/stores/habits.svelte'

  let editorOpen = $state(false)
  let editing = $state<Habit | null>(null)
  let showNotDue = $state(false)

  const day = $derived(habits.selectedDay)
  const due = $derived(habits.activeHabits.filter((h) => isDue(h, day)))
  const notDue = $derived(habits.activeHabits.filter((h) => !isDue(h, day)))
  const doneCount = $derived(due.filter((h) => habits.logFor(h.id, day)?.complete).length)

  const heading = $derived.by(() => {
    if (day === habits.today) return t('habits.day.today')
    if (day === addDays(habits.today, -1)) return t('habits.day.yesterday')
    if (day === addDays(habits.today, 1)) return t('habits.day.tomorrow')
    return formatLongDate(day, i18n.locale).split(',')[0]
  })

  function edit(habit: Habit | null) {
    editing = habit
    editorOpen = true
  }
</script>

<PageLayout title={t('habits.title')} tabs brand>
  <section class="flex flex-col gap-5">
    <header class="flex items-end justify-between gap-4">
      <div>
        <h2 class="text-2xl font-bold">{heading}</h2>
        <p class="text-sm text-muted">{formatLongDate(day, i18n.locale)}</p>
      </div>
      {#if day !== habits.today}
        <button
          type="button"
          class="btn-secondary px-3 py-1.5"
          onclick={() => (habits.selectedDay = habits.today)}
        >
          {t('habits.toToday')}
        </button>
      {/if}
    </header>

    <WeekStrip bind:selected={habits.selectedDay} />

    <TodoSection {day} />

    <!-- Past days only show the bag if something was packed; nothing to plan there. -->
    {#if habits.settings.gymBag && (day >= habits.today || habits.logFor(GYM_BAG_ID, day))}
      <GymBagCard {day} />
    {/if}

    {#if habits.activeHabits.length === 0}
      <div class="flex flex-col items-start gap-3 card p-5">
        <p class="text-lg font-semibold">{t('habits.emptyTitle')}</p>
        <p class="text-sm text-muted">{t('habits.emptyText')}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-primary" onclick={() => edit(null)}>
            <Icon name="plus" class="size-4" />
            {t('habits.createFirst')}
          </button>
          <a class="btn-secondary" href={href({ name: 'data' })}>
            <Icon name="upload" class="size-4" />
            {t('habits.import.title')}
          </a>
        </div>
      </div>
    {:else}
      <div class="flex items-center justify-between">
        <p class="text-xs font-medium tracking-wide text-muted uppercase">
          {due.length
            ? t('habits.routines', { done: doneCount, total: due.length })
            : t('habits.routinesNone')}
        </p>
        {#if day > habits.today}
          <p class="text-xs font-medium tracking-wide text-muted uppercase">
            {t('habits.preview')}
          </p>
        {/if}
      </div>

      <div class="flex flex-col gap-3">
        {#each due as habit (`${habit.id}:${day}`)}
          <HabitCard {habit} {day} onedit={edit} />
        {/each}
      </div>

      {#if due.length && doneCount === due.length && day <= habits.today}
        <p class="text-center text-muted">
          {t('habits.allDone')}
          <span class="font-semibold text-success">{t('habits.allDoneNice')}</span>
        </p>
      {/if}

      {#if notDue.length}
        <div class="flex flex-col gap-3">
          <button
            type="button"
            class="flex min-h-11 items-center gap-2 text-xs font-medium tracking-wide text-muted uppercase"
            aria-expanded={showNotDue}
            onclick={() => (showNotDue = !showNotDue)}
          >
            {t('habits.notDue', { count: notDue.length })}
            <Icon
              name="down"
              class={showNotDue
                ? 'size-4 rotate-180 transition-transform'
                : 'size-4 transition-transform'}
            />
          </button>
          {#if showNotDue}
            {#each notDue as habit (`${habit.id}:${day}`)}
              <HabitCard {habit} {day} onedit={edit} />
            {/each}
          {/if}
        </div>
      {/if}

      <button type="button" class="btn-secondary self-center" onclick={() => edit(null)}>
        <Icon name="plus" class="size-4" />
        {t('habits.addRoutine')}
      </button>
    {/if}
  </section>
</PageLayout>

<HabitEditor bind:open={editorOpen} habit={editing} />
