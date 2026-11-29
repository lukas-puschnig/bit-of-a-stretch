<script lang="ts">
  import type { DateKey } from '../../lib/habits/date'
  import { relativeDay } from '../../lib/habits/todos'
  import type { Todo } from '../../lib/habits/types'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import Icon from '../Icon.svelte'
  import CheckCircle from '../ui/CheckCircle.svelte'

  interface Props {
    todo: Todo
    /** The shown day, which decides when it is checked off. */
    day: DateKey
    onedit: (todo: Todo) => void
  }

  let { todo, day, onedit }: Props = $props()

  const done = $derived(!!todo.doneOn)
  const overdue = $derived(!done && !!todo.day && todo.day < habits.today)
  /** Reminder time; with its day when that is not the shown one (e.g. snoozed). */
  const reminder = $derived.by(() => {
    if (done || !todo.remindAt) return null
    const [rDay, rTime] = todo.remindAt.split('T')
    return rDay === day ? rTime : `${relativeDay(rDay, habits.today, i18n.locale)} ${rTime}`
  })
</script>

<li class="flex min-h-11 items-center gap-1">
  <button
    type="button"
    class="grid size-11 shrink-0 place-items-center rounded-full"
    aria-pressed={done}
    aria-label={done
      ? t('habits.todo.reopen', { title: todo.title })
      : t('habits.todo.check', { title: todo.title })}
    onclick={() => habits.toggleTodo(todo.id, day)}
  >
    <CheckCircle checked={done} size={22} />
  </button>
  <button
    type="button"
    class="min-w-0 flex-1 py-1.5 text-left"
    aria-label={t('common.edit', { name: todo.title })}
    onclick={() => onedit(todo)}
  >
    <span class={['block transition-colors', done && 'text-muted line-through']}>
      {todo.title}
    </span>
    {#if overdue || todo.notes || reminder}
      <span class="flex gap-2 text-xs text-muted">
        {#if overdue}
          {@const since = relativeDay(todo.day, habits.today, i18n.locale)}
          <!-- "Since yesterday" in lower case, weekdays and dates as they are. -->
          <span class="text-danger"
            >{t('habits.todo.since', {
              day:
                since === t('habits.day.yesterday') ? since.toLocaleLowerCase(i18n.locale) : since,
            })}</span
          >
        {/if}
        {#if reminder}
          <span class="inline-flex shrink-0 items-center gap-1"
            ><Icon name="bell" class="size-3" />{reminder}</span
          >
        {/if}
        {#if todo.notes}<span class="truncate">{todo.notes}</span>{/if}
      </span>
    {/if}
  </button>
</li>
