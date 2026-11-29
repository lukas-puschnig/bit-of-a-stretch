<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import type { DateKey } from '../../lib/habits/date'
  import { isNative } from '../../lib/habits/native'
  import { remindKey } from '../../lib/habits/todos'
  import type { Todo } from '../../lib/habits/types'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import { AutoSaver } from '../../lib/util/autosave'
  import Icon from '../Icon.svelte'
  import Sheet from '../ui/Sheet.svelte'
  import DayChips from './DayChips.svelte'

  interface Props {
    open: boolean
    todo: Todo | null
  }

  let { open = $bindable(), todo }: Props = $props()

  let title = $state('')
  let notes = $state('')
  let day = $state<DateKey | null>(null)
  let time = $state('')

  const saver = new AutoSaver()
  let lastSaved = ''
  let deleted = false

  $effect(() => {
    if (!open || !todo) return
    untrack(() => {
      title = todo.title
      notes = todo.notes ?? ''
      day = todo.day ?? null
      time = todo.remindAt?.split('T')[1] ?? ''
      deleted = false
      lastSaved = JSON.stringify(build() ?? null)
    })
  })

  /** Reminder on the planned day (without one: today); unchanged keeps e.g. a snooze. */
  function reminder(source: Todo): string | undefined {
    if (!time) return undefined
    const [oldDay, oldTime] = source.remindAt?.split('T') ?? []
    if (source.remindAt && oldTime === time && (day ?? null) === (source.day ?? null) && oldDay) {
      return source.remindAt
    }
    return remindKey(day ?? habits.today, time)
  }

  function build(): Todo | undefined {
    if (!todo || !title.trim()) return undefined
    // The latest stored state, so a check-off meanwhile is kept.
    const current = habits.todos.find((x) => x.id === todo.id) ?? todo
    const remindAt = reminder(current)
    return {
      id: current.id,
      title: title.trim(),
      createdOn: current.createdOn,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(day ? { day } : {}),
      ...(remindAt ? { remindAt } : {}),
      ...(current.doneOn ? { doneOn: current.doneOn } : {}),
    }
  }

  // Changes are saved shortly after they are made.
  $effect(() => {
    if (!open) return
    void [title, notes, day, time]
    const value = untrack(build)
    const json = JSON.stringify(value ?? null)
    if (!value || json === lastSaved || deleted) return
    saver.schedule(async () => {
      lastSaved = json
      await habits.saveTodo(value)
    })
  })

  onDestroy(() => saver.destroy())

  function remove() {
    if (!todo) return
    deleted = true
    saver.cancel()
    void habits.deleteTodo(todo.id)
    open = false
  }
</script>

<Sheet bind:open title={t('habits.todo.heading')} onclose={() => void saver.flush()}>
  <form class="flex flex-col gap-6" onsubmit={(e) => e.preventDefault()}>
    <label>
      <span class="label">{t('habits.editor.title')}</span>
      <input class="field" bind:value={title} required />
    </label>

    <div>
      <span class="label">{t('habits.todo.when')}</span>
      <DayChips bind:value={day} today={habits.today} />
    </div>

    <div class="flex flex-col gap-1.5">
      <label class="flex items-center justify-between gap-4">
        <span class="label mb-0 flex items-center gap-2">
          <Icon name="bell" class="size-3.5" />
          {t('habits.todo.reminder')}
        </span>
        <span class="flex items-center gap-1">
          <input class="field w-32" type="time" bind:value={time} />
          {#if time}
            <button
              type="button"
              class="icon-btn size-10 text-muted"
              aria-label={t('habits.todo.removeReminder')}
              onclick={() => (time = '')}
            >
              <Icon name="close" class="size-[18px]" />
            </button>
          {/if}
        </span>
      </label>
      {#if !isNative}
        <p class="text-xs text-muted">{t('habits.editor.androidOnly')}</p>
      {/if}
    </div>

    <label>
      <span class="label">{t('habits.editor.notes')}</span>
      <textarea
        class="min-h-20 field"
        bind:value={notes}
        placeholder={t('habits.editor.optionalPlaceholder')}></textarea>
    </label>

    <div class="flex flex-wrap items-center gap-2 pt-2">
      <button type="button" class="btn-primary" onclick={() => (open = false)}>
        <Icon name="check" class="size-4" />
        {t('common.done')}
      </button>
      <button
        type="button"
        class="ml-auto btn-danger"
        aria-label={t('common.remove', { name: title })}
        title={t('common.delete')}
        onclick={remove}
      >
        <Icon name="trash" class="size-4" />
      </button>
      <p class="w-full text-xs text-muted">{t('common.autosave')}</p>
    </div>
  </form>
</Sheet>
