<script lang="ts">
  import { slide } from 'svelte/transition'
  import { weekdayLong, weekdayOf, type DateKey } from '../../lib/habits/date'
  import {
    ACTIVITIES,
    bagList,
    GYM_BAG_ID,
    readBag,
    suggestActivities,
    type Activity,
  } from '../../lib/habits/gymbag'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import Icon from '../Icon.svelte'
  import CheckCircle from '../ui/CheckCircle.svelte'
  import ProgressRing from '../ui/ProgressRing.svelte'

  interface Props {
    day: DateKey
  }

  let { day }: Props = $props()

  const log = $derived(habits.logFor(GYM_BAG_ID, day))
  const bag = $derived(readBag(log))
  const list = $derived(bagList(bag))
  const chosen = $derived(bag.activities.size > 0)
  const complete = $derived(chosen && list.packed === list.total)
  const gymDay = $derived(habits.settings.gymDays.includes(weekdayOf(day)))
  /** Off: marked as a day without gym, or a rest day by the settings and nothing picked. */
  let wantsGymOn = $state<DateKey>()
  const off = $derived(bag.off || (!chosen && !gymDay && wantsGymOn !== day))
  const suggestion = $derived(chosen || off ? [] : suggestActivities(habits.logs, day))
  const names = (list: readonly Activity[]) =>
    list.map((a) => t(`habits.gym.activity.${a}`)).join(' · ')

  let manualOpen = $state<boolean | null>(null)
  // Folds away once everything is packed, like a finished habit.
  const open = $derived(manualOpen ?? !(complete && habits.settings.collapseDone))

  function setOff(value: boolean) {
    wantsGymOn = value ? undefined : day
    manualOpen = null
    void habits.setGymOff(day, value)
  }
</script>

{#if off}
  <!-- A day without gym: one quiet line, ready to change the mind. -->
  <article class="flex items-center gap-3 card px-4 py-2.5">
    <span class="grid size-8 place-items-center text-lg grayscale" aria-hidden="true">🏋️</span>
    <p class="min-w-0 flex-1 truncate text-sm text-muted">
      {bag.off ? t('habits.gym.off') : t('habits.gym.restDay')}
    </p>
    <button type="button" class="btn-secondary px-3 py-1.5 text-sm" onclick={() => setOff(false)}>
      {t('habits.gym.goAnyway')}
    </button>
  </article>
{:else if !chosen}
  <!-- Nothing picked yet: just the question, the list follows the answer. -->
  <article class="card p-4">
    <div class="flex items-center gap-3">
      <span class="grid size-11 place-items-center text-2xl" aria-hidden="true">🎒</span>
      <div class="min-w-0 flex-1">
        <h3 class="truncate font-semibold">{t('habits.gym.title')}</h3>
        <p class="truncate text-xs text-muted">{t('habits.gym.pick')}</p>
      </div>
    </div>
    {#if suggestion.length}
      <button
        type="button"
        class="mt-3 flex w-full items-center gap-2 rounded-xl bg-accent/10 px-3 py-2.5 text-left text-sm text-accent transition-colors hover:bg-accent/15"
        onclick={() => habits.setGymActivities(day, suggestion)}
      >
        <Icon name="repeat" class="size-4 shrink-0" />
        <span class="min-w-0 flex-1 truncate">
          {t('habits.gym.likeLast', { day: weekdayLong(weekdayOf(day), i18n.locale) })}
          <span class="font-semibold">{names(suggestion)}</span>
        </span>
      </button>
    {/if}
    <div class="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t('habits.gym.today')}>
      {#each ACTIVITIES as activity (activity)}
        <button
          type="button"
          class="h-9 rounded-full bg-tint/6 px-3.5 text-sm font-medium text-muted transition-colors hover:text-fg"
          onclick={() => habits.toggleGymActivity(day, activity)}
        >
          {t(`habits.gym.activity.${activity}`)}
        </button>
      {/each}
      <button
        type="button"
        class="h-9 rounded-full border border-dashed border-line px-3.5 text-sm font-medium text-muted transition-colors hover:text-fg"
        onclick={() => setOff(true)}
      >
        {t('habits.gym.noGym')}
      </button>
    </div>
  </article>
{:else}
  <article class="card p-4">
    <div class="flex items-center gap-3">
      <ProgressRing
        ratio={list.total ? list.packed / list.total : 0}
        size={44}
        stroke={4}
        color="var(--color-accent)"
      >
        {#if complete}
          <CheckCircle checked size={30} />
        {:else}
          <span class="text-xs text-muted tabular-nums">{list.packed}/{list.total}</span>
        {/if}
      </ProgressRing>
      <button
        type="button"
        class="min-w-0 flex-1 text-left"
        aria-expanded={open}
        onclick={() => (manualOpen = !open)}
      >
        <h3 class={['truncate font-semibold', complete && 'text-muted']}>
          {t('habits.gym.title')}
        </h3>
        <p class="truncate text-xs text-muted">
          {names(ACTIVITIES.filter((a) => bag.activities.has(a)))}
        </p>
      </button>
      <button
        type="button"
        class="-mr-2 icon-btn shrink-0 text-muted hover:text-fg"
        aria-label={open ? t('habits.card.collapse') : t('habits.card.expand')}
        onclick={() => (manualOpen = !open)}
      >
        <Icon
          name="down"
          class={open ? 'size-5 rotate-180 transition-transform' : 'size-5 transition-transform'}
        />
      </button>
    </div>

    {#if open}
      <div transition:slide={{ duration: 200 }}>
        <!-- What is on today; the list below follows right away. -->
        <div class="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t('habits.gym.today')}>
          {#each ACTIVITIES as activity (activity)}
            {@const on = bag.activities.has(activity)}
            <button
              type="button"
              class={[
                'h-9 rounded-full px-3.5 text-sm font-medium transition-colors',
                on ? 'bg-accent text-white' : 'bg-tint/6 text-muted hover:text-fg',
              ]}
              aria-pressed={on}
              onclick={() => habits.toggleGymActivity(day, activity)}
            >
              {t(`habits.gym.activity.${activity}`)}
            </button>
          {/each}
        </div>

        <ul class="mt-3 border-t border-line/60 pt-1">
          {#each list.items as item (item.id)}
            {@const done = item.isPacked && item.isNeeded}
            <li>
              <button
                type="button"
                class={[
                  'flex min-h-11 w-full items-center gap-3 py-1.5 text-left transition-opacity',
                  !item.isNeeded && 'opacity-40',
                ]}
                aria-pressed={done}
                aria-disabled={!item.isNeeded}
                onclick={() => item.isNeeded && habits.toggleGymItem(day, item.id)}
              >
                <CheckCircle checked={done} size={22} dashed={!item.isNeeded} />
                <span class={['flex-1 transition-colors', done && 'text-muted line-through']}>
                  <span class="mr-1">{item.emoji}</span>{t(`habits.gym.item.${item.id}`)}
                </span>
                {#if !item.isNeeded}
                  <span class="shrink-0 text-xs text-muted">{t('habits.gym.notNeeded')}</span>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
        <button
          type="button"
          class="mt-1 text-xs text-muted underline-offset-2 hover:text-fg hover:underline"
          onclick={() => setOff(true)}
        >
          {t('habits.gym.noGym')}
        </button>
      </div>
    {/if}
  </article>
{/if}
