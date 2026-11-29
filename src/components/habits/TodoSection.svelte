<script lang="ts">
  import type { DateKey } from '../../lib/habits/date'
  import { somedayTodos, todosFor } from '../../lib/habits/todos'
  import type { Todo } from '../../lib/habits/types'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import Icon from '../Icon.svelte'
  import QuickAdd from './QuickAdd.svelte'
  import TodoEditor from './TodoEditor.svelte'
  import TodoItem from './TodoItem.svelte'

  interface Props {
    day: DateKey
  }

  let { day }: Props = $props()

  let editing = $state<Todo | null>(null)
  let editorOpen = $state(false)
  let showSomeday = $state(false)

  const list = $derived(todosFor(habits.todos, day, habits.today))
  const someday = $derived(somedayTodos(habits.todos))
  const past = $derived(day < habits.today)

  function edit(todo: Todo) {
    editing = todo
    editorOpen = true
  }
</script>

<section class="flex flex-col gap-2 card px-4 pt-4 pb-3">
  <div class="flex items-center justify-between">
    <h2 class="text-xs font-medium tracking-wide text-muted uppercase">
      {t('habits.todos.title')}
    </h2>
    {#if list.open.length || list.done.length}
      <span class="text-xs text-muted tabular-nums">
        {list.done.length} / {list.open.length + list.done.length}
      </span>
    {/if}
  </div>

  {#if !past}
    <QuickAdd defaultDay={day} />
  {/if}

  {#if list.open.length || list.done.length}
    <ul class="-ml-2.5 flex flex-col">
      {#each list.open as todo (todo.id)}
        <TodoItem {todo} {day} onedit={edit} />
      {/each}
      {#each list.done as todo (todo.id)}
        <TodoItem {todo} {day} onedit={edit} />
      {/each}
    </ul>
  {:else if past}
    <p class="py-2 text-xs text-muted">{t('habits.todos.nothingDone')}</p>
  {/if}

  {#if !past && someday.length}
    <button
      type="button"
      class="flex min-h-11 items-center gap-2 text-xs font-medium tracking-wide text-muted uppercase"
      aria-expanded={showSomeday}
      onclick={() => (showSomeday = !showSomeday)}
    >
      {t('habits.todos.someday', { count: someday.length })}
      <Icon
        name="down"
        class={showSomeday
          ? 'size-4 rotate-180 transition-transform'
          : 'size-4 transition-transform'}
      />
    </button>
    {#if showSomeday}
      <ul class="-ml-2.5 flex flex-col">
        {#each someday as todo (todo.id)}
          <TodoItem {todo} {day} onedit={edit} />
        {/each}
      </ul>
    {/if}
  {/if}
</section>

<TodoEditor bind:open={editorOpen} todo={editing} />
