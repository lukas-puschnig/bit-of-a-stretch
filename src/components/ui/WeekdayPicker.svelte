<script lang="ts">
  import { orderedWeekdays, weekdayLong, weekdayShort, type Weekday } from '../../lib/habits/date'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'

  interface Props {
    value: Weekday[]
    weekStart: Weekday
    size?: 'md' | 'sm'
  }

  let { value = $bindable(), weekStart, size = 'md' }: Props = $props()

  function toggle(day: Weekday) {
    value = value.includes(day) ? value.filter((d) => d !== day) : [...value, day]
  }
</script>

<div class="flex gap-1.5" role="group" aria-label={t('habits.weekdays')}>
  {#each orderedWeekdays(weekStart) as day (day)}
    {@const on = value.includes(day)}
    <button
      type="button"
      class={[
        'grid flex-1 place-items-center rounded-full border font-semibold transition-colors',
        size === 'md' ? 'h-11 text-sm' : 'h-8 text-xs',
        on ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted',
      ]}
      aria-pressed={on}
      aria-label={weekdayLong(day, i18n.locale)}
      onclick={() => toggle(day)}
    >
      {weekdayShort(day, i18n.locale)}
    </button>
  {/each}
</div>
