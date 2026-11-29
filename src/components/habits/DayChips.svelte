<script lang="ts">
  import { addDays, type DateKey } from '../../lib/habits/date'
  import { relativeDay } from '../../lib/habits/todos'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import Icon from '../Icon.svelte'

  interface Props {
    /** null = someday */
    value: DateKey | null
    today: DateKey
  }

  let { value = $bindable(), today }: Props = $props()

  const tomorrow = $derived(addDays(today, 1))
  const custom = $derived(!!value && value !== today && value !== tomorrow)

  const chip = (active: boolean) => [
    'relative inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
    active ? 'border-accent bg-accent/12 text-accent' : 'border-line text-muted hover:text-fg',
  ]
  // Keep the focus in the input, so typing can go on.
  const keepFocus = (e: PointerEvent) => e.preventDefault()
</script>

<div class="flex flex-wrap gap-2" role="radiogroup" aria-label={t('habits.chips.label')}>
  <button
    type="button"
    role="radio"
    aria-checked={value === today}
    class={chip(value === today)}
    onpointerdown={keepFocus}
    onclick={() => (value = today)}>{t('habits.day.today')}</button
  >
  <button
    type="button"
    role="radio"
    aria-checked={value === tomorrow}
    class={chip(value === tomorrow)}
    onpointerdown={keepFocus}
    onclick={() => (value = tomorrow)}>{t('habits.day.tomorrow')}</button
  >
  <label class={chip(custom)}>
    <Icon name="calendar" class="size-3.5" />
    {custom ? relativeDay(value, today, i18n.locale) : t('habits.chips.date')}
    <input
      type="date"
      class="absolute inset-0 cursor-pointer opacity-0"
      aria-label={t('habits.chips.pick')}
      min={today}
      value={custom ? value : ''}
      onclick={(e) => {
        try {
          e.currentTarget.showPicker()
        } catch {
          /* some browsers open the picker by themselves */
        }
      }}
      onchange={(e) => e.currentTarget.value && (value = e.currentTarget.value)}
    />
  </label>
  <button
    type="button"
    role="radio"
    aria-checked={value === null}
    class={chip(value === null)}
    onpointerdown={keepFocus}
    onclick={() => (value = null)}>{t('habits.day.someday')}</button
  >
</div>
