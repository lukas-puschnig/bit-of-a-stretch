<script lang="ts">
  import type { DateKey } from '../../lib/habits/date'
  import { parseQuickAdd } from '../../lib/habits/todos'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import Icon from '../Icon.svelte'
  import DayChips from './DayChips.svelte'

  interface Props {
    /** Used while neither a day word nor a chip is chosen. */
    defaultDay: DateKey | null
  }

  let { defaultDay }: Props = $props()

  let text = $state('')
  /** Day chosen by chip; undefined = use the default. */
  let manual = $state<DateKey | null | undefined>(undefined)
  let focused = $state(false)
  let container: HTMLFormElement | undefined = $state()
  let input: HTMLInputElement

  // Choosing another day in the week strip brings its default back.
  $effect(() => {
    void defaultDay
    manual = undefined
  })

  const parsed = $derived(parseQuickAdd(text, habits.today, habits.settings.weekStart))
  const day = $derived(
    parsed.day !== undefined ? parsed.day : manual !== undefined ? manual : defaultDay,
  )
  const expanded = $derived(focused || text.length > 0)

  function pick(value: DateKey | null) {
    // A typed day word is replaced by the chip.
    if (parsed.day !== undefined) text = parsed.title
    manual = value
  }

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (!parsed.title) return
    void habits.addTodo(parsed.title, day, parsed.time)
    text = ''
    input.focus()
  }
</script>

<form
  bind:this={container}
  class="flex flex-col gap-3"
  onsubmit={submit}
  onfocusin={() => (focused = true)}
  onfocusout={() => setTimeout(() => (focused = !!container?.contains(document.activeElement)), 0)}
>
  <div class="flex items-center gap-2">
    <Icon name="plus" class="size-5 shrink-0 text-muted" />
    <input
      bind:this={input}
      bind:value={text}
      class="field flex-1 border-transparent bg-bg"
      placeholder={t('habits.quick.placeholder')}
      aria-label={t('habits.quick.label')}
      enterkeyhint="done"
      autocomplete="off"
    />
    {#if parsed.title}
      <button
        type="submit"
        class="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-white"
        aria-label={t('habits.quick.add')}
      >
        <Icon name="arrowUp" class="size-5" />
      </button>
    {/if}
  </div>
  {#if expanded}
    <div class="flex flex-col gap-2 pl-7">
      <DayChips bind:value={() => day, pick} today={habits.today} />
      {#if parsed.time}
        <p class="flex items-center gap-1.5 text-xs text-accent">
          <Icon name="bell" class="size-3.5" />
          {t('habits.quick.reminder', { time: parsed.time })}
        </p>
      {:else if !text}
        <p class="text-xs text-muted">{t('habits.quick.tip')}</p>
      {/if}
    </div>
  {/if}
</form>
