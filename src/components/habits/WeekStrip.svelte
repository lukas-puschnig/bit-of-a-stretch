<script lang="ts">
  import { fromKey, weekdayOf, weekdayShort, weekOf, type DateKey } from '../../lib/habits/date'
  import { dayRatio } from '../../lib/habits/schedule'
  import { openCount } from '../../lib/habits/todos'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import ProgressRing from '../ui/ProgressRing.svelte'

  interface Props {
    selected: DateKey
  }

  let { selected = $bindable() }: Props = $props()

  const days = $derived(weekOf(selected, habits.settings.weekStart))
</script>

<div class="grid grid-cols-7 gap-1">
  {#each days as day (day)}
    {@const ratio = dayRatio(habits.activeHabits, day, habits.logs)}
    {@const todos = openCount(habits.todos, day, habits.today)}
    {@const isSelected = day === selected}
    {@const isToday = day === habits.today}
    <button
      type="button"
      class={[
        'flex flex-col items-center gap-1 rounded-xl pt-2 pb-1 transition-colors',
        isSelected ? 'bg-surface shadow-sm ring-1 ring-line/60' : 'hover:bg-tint/5',
      ]}
      aria-pressed={isSelected}
      aria-label={fromKey(day).toLocaleDateString(i18n.locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }) + (todos ? `, ${t('habits.week.openTodos', { count: todos })}` : '')}
      onclick={() => (selected = day)}
    >
      <span
        class={[
          'text-[11px] font-medium tracking-wide uppercase',
          isToday ? 'text-accent' : 'text-muted',
        ]}
      >
        {weekdayShort(weekdayOf(day), i18n.locale)}
      </span>
      <ProgressRing ratio={day > habits.today ? 0 : (ratio ?? 0)} size={34} stroke={3}>
        <span class={['text-xs tabular-nums', ratio === null && 'text-muted']}>
          {fromKey(day).getDate()}
        </span>
      </ProgressRing>
      <!-- Dot: open tasks on that day -->
      <span
        class={['size-1 rounded-full', todos ? 'bg-accent' : 'bg-transparent']}
        aria-hidden="true"
      ></span>
    </button>
  {/each}
</div>
