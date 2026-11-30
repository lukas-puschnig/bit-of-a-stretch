<script lang="ts">
  import { slide } from 'svelte/transition'
  import type { DateKey } from '../../lib/habits/date'
  import { ACTIVITIES, bagList, GYM_BAG_ID, readBag } from '../../lib/habits/gymbag'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import Icon from '../Icon.svelte'
  import CheckCircle from '../ui/CheckCircle.svelte'
  import ProgressRing from '../ui/ProgressRing.svelte'

  interface Props {
    day: DateKey
  }

  let { day }: Props = $props()

  const bag = $derived(readBag(habits.logFor(GYM_BAG_ID, day)))
  const list = $derived(bagList(bag))
  const chosen = $derived(bag.activities.size > 0)
  const complete = $derived(chosen && list.packed === list.total)

  let manualOpen = $state<boolean | null>(null)
  // Folds away once everything is packed, like a finished habit.
  const open = $derived(manualOpen ?? !(complete && habits.settings.collapseDone))
</script>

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
        {chosen
          ? ACTIVITIES.filter((a) => bag.activities.has(a))
              .map((a) => t(`habits.gym.activity.${a}`))
              .join(' · ')
          : t('habits.gym.pick')}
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
    </div>
  {/if}
</article>
