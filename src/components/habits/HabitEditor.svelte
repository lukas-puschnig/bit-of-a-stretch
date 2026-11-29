<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { slide } from 'svelte/transition'
  import { moveItem, sortable } from '../../lib/actions/sortable'
  import { DEFAULT_HABIT_COLOR, HABIT_COLORS, habitColor } from '../../lib/habits/colors'
  import type { Weekday } from '../../lib/habits/date'
  import { describeDays, PRESETS } from '../../lib/habits/format'
  import { isNative } from '../../lib/habits/native'
  import type { Habit, Subtask } from '../../lib/habits/types'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import { uid } from '../../lib/training/workout'
  import { AutoSaver } from '../../lib/util/autosave'
  import { freeName } from '../../lib/util/format'
  import Icon from '../Icon.svelte'
  import Switch from '../Switch.svelte'
  import EmojiPicker from '../ui/EmojiPicker.svelte'
  import Segmented from '../ui/Segmented.svelte'
  import Sheet from '../ui/Sheet.svelte'
  import WeekdayPicker from '../ui/WeekdayPicker.svelte'

  interface Props {
    open: boolean
    /** Habit to edit; null creates a new one. */
    habit: Habit | null
  }

  let { open = $bindable(), habit }: Props = $props()

  /** Reminder intervals in minutes; 0 = once. */
  const INTERVALS = [0, 5, 10, 15, 30, 60]

  // Form state, filled from the habit on opening and saved automatically.
  let id = $state('')
  let createdOn = $state('')
  let title = $state('')
  let time = $state('')
  let notes = $state('')
  let color = $state<string | undefined>(undefined)
  /** -1 = no reminder, otherwise the interval (0 = once). */
  let remind = $state(-1)
  let paused = $state(false)
  let mode = $state<'weekly' | 'interval'>('weekly')
  let days = $state<Weekday[]>([])
  let every = $state(2)
  let start = $state('')
  let subtasks = $state<Subtask[]>([])
  let newSubtask = $state('')
  let detailsOpen = $state<string | null>(null)
  /** Whether the habit is in the store, i.e. not a new one that was never saved. */
  let stored = $state(false)

  const saver = new AutoSaver()
  let lastSaved = ''

  $effect(() => {
    if (!open) return
    untrack(() => {
      const h = habit
      id = h?.id ?? uid()
      createdOn = h?.createdOn ?? habits.today
      title = h?.title ?? ''
      time = h?.time ?? ''
      notes = h?.notes ?? ''
      color = h?.color
      remind = h?.reminder ? h.reminder.every : -1
      paused = !!h?.archived
      mode = h?.schedule.type ?? 'weekly'
      days = h?.schedule.type === 'weekly' ? [...h.schedule.days] : [1, 2, 3, 4, 5, 6, 7]
      every = h?.schedule.type === 'interval' ? h.schedule.every : 2
      start = h?.schedule.type === 'interval' ? h.schedule.start : habits.today
      subtasks = h?.subtasks.map((s) => ({ ...s, days: s.days ? [...s.days] : undefined })) ?? []
      newSubtask = ''
      detailsOpen = null
      stored = !!h
      lastSaved = JSON.stringify(build() ?? null)
    })
  })

  function cleanSubtask(s: Subtask): Subtask {
    return {
      id: s.id,
      title: s.title.trim(),
      ...(s.emoji ? { emoji: s.emoji } : {}),
      ...(s.days?.length ? { days: [...s.days].sort() } : {}),
      ...(s.optional ? { optional: true } : {}),
      ...(s.time ? { time: s.time } : {}),
      ...(s.time && s.nag ? { nag: s.nag } : {}),
    }
  }

  /** The habit as it stands, or undefined while it cannot be saved. */
  function build(): Habit | undefined {
    const valid =
      title.trim().length > 0 && (mode === 'interval' ? every >= 1 && !!start : days.length > 0)
    if (!valid) return undefined
    return {
      id,
      title: title.trim(),
      ...(time && { time }),
      ...(notes.trim() && { notes: notes.trim() }),
      ...(color && { color }),
      ...(time && remind >= 0 && { reminder: { every: remind } }),
      ...(paused && { archived: true }),
      createdOn,
      schedule:
        mode === 'weekly'
          ? { type: 'weekly', days: [...days].sort() }
          : { type: 'interval', every: Math.floor(every), start },
      subtasks: subtasks.filter((s) => s.title.trim()).map(cleanSubtask),
    }
  }

  // Each change is saved shortly after it is made.
  $effect(() => {
    if (!open) return
    const value = build()
    const json = JSON.stringify(value ?? null)
    if (!value || json === lastSaved) return
    saver.schedule(async () => {
      lastSaved = json
      stored = true
      await habits.saveHabit(value)
    })
  })

  onDestroy(() => saver.destroy())

  function addSubtask() {
    const text = newSubtask.trim()
    if (!text) return
    subtasks.push({ id: uid(), title: text })
    newSubtask = ''
  }

  function onclose() {
    // A step typed but not yet added is kept; save the final state right away,
    // as the autosave effect no longer runs once the sheet is closed.
    addSubtask()
    saver.cancel()
    const value = build()
    const json = JSON.stringify(value ?? null)
    if (value && json !== lastSaved) {
      lastSaved = json
      void habits.saveHabit(value)
    }
  }

  /** Short description of a step's extra options. */
  function summary(s: Subtask): string[] {
    const out: string[] = []
    if (s.days?.length) out.push(describeDays(s.days, habits.settings.weekStart, i18n.locale))
    if (s.optional) out.push(t('habits.card.optional'))
    if (s.time) {
      out.push(
        s.nag
          ? `${s.time} · ${t('habits.editor.important')}, ${t('habits.editor.every', { count: s.nag })}`
          : s.time,
      )
    }
    return out
  }

  async function duplicate() {
    const source = build()
    if (!source) return
    await saver.flush()
    const copy: Habit = {
      ...structuredClone(source),
      id: uid(),
      title: freeName(
        t('common.copyName', { name: source.title }),
        habits.habits.map((h) => h.title),
      ),
      subtasks: source.subtasks.map((s) => ({ ...s, id: uid() })),
      createdOn: habits.today,
    }
    await habits.saveHabit(copy)
    open = false
  }

  async function remove() {
    if (!stored || !confirm(t('habits.editor.confirmDelete', { title: title.trim() || '…' })))
      return
    saver.cancel()
    lastSaved = JSON.stringify(build() ?? null)
    newSubtask = ''
    await habits.deleteHabit(id)
    open = false
  }
</script>

<Sheet bind:open title={habit ? t('habits.editor.edit') : t('habits.editor.new')} {onclose}>
  <form class="flex flex-col gap-6" onsubmit={(e) => e.preventDefault()}>
    <div class="grid grid-cols-[1fr_auto] gap-3">
      <label>
        <span class="label">{t('habits.editor.title')}</span>
        <!-- svelte-ignore a11y_autofocus -->
        <input
          class="field"
          bind:value={title}
          placeholder={t('habits.editor.titlePlaceholder')}
          autofocus={!habit}
          maxlength="80"
        />
      </label>
      <label>
        <span class="label">{t('habits.editor.time')}</span>
        <input class="field w-32" type="time" bind:value={time} />
      </label>
    </div>
    {#if !title.trim()}
      <p class="-mt-4 text-xs text-muted">{t('habits.editor.needsTitle')}</p>
    {/if}

    {#if time}
      <label class="flex items-center justify-between gap-4" transition:slide={{ duration: 150 }}>
        <span class="flex items-center gap-2">
          <Icon name="bell" class="size-4 text-muted" />
          {t('habits.editor.remind')}
        </span>
        <select class="field w-44" bind:value={remind}>
          <option value={-1}>{t('habits.editor.remindNo')}</option>
          {#each INTERVALS as m (m)}
            <option value={m}
              >{m
                ? t('habits.editor.remindUntilDone', { count: m })
                : t('habits.editor.remindOnce')}</option
            >
          {/each}
        </select>
      </label>
    {/if}

    <section>
      <span class="label">{t('habits.editor.color')}</span>
      <div class="flex flex-wrap gap-2" role="radiogroup" aria-label={t('habits.editor.color')}>
        {#each HABIT_COLORS as c (c)}
          {@const active = (color ?? DEFAULT_HABIT_COLOR) === c}
          <button
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={c}
            class={[
              'grid size-9 place-items-center rounded-full border-2 transition-colors',
              active ? 'border-fg' : 'border-transparent',
            ]}
            onclick={() => (color = c === DEFAULT_HABIT_COLOR ? undefined : c)}
          >
            <span class="size-6 rounded-full" style:background={habitColor(c)}></span>
          </button>
        {/each}
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <span class="label mb-0">{t('habits.editor.rhythm')}</span>
      <Segmented
        bind:value={mode}
        label={t('habits.editor.rhythm')}
        options={[
          { value: 'weekly', label: t('habits.editor.weekly') },
          { value: 'interval', label: t('habits.editor.interval') },
        ]}
      />
      {#if mode === 'weekly'}
        <WeekdayPicker bind:value={days} weekStart={habits.settings.weekStart} />
        <div class="flex flex-wrap gap-2">
          {#each PRESETS as preset (preset.label)}
            <button
              type="button"
              class="h-8 rounded-lg border border-line px-3 text-xs text-muted hover:text-fg"
              onclick={() => (days = [...preset.days])}
            >
              {t(preset.label)}
            </button>
          {/each}
        </div>
      {:else}
        <div class="grid grid-cols-2 gap-3">
          <label>
            <span class="mb-1.5 block text-xs text-muted">{t('habits.editor.everyDays')}</span>
            <input class="field" type="number" min="1" max="365" bind:value={every} />
          </label>
          <label>
            <span class="mb-1.5 block text-xs text-muted">{t('habits.editor.from')}</span>
            <input class="field" type="date" bind:value={start} />
          </label>
        </div>
      {/if}
    </section>

    <section class="flex flex-col gap-2">
      <span class="label mb-0">{t('habits.editor.steps')}</span>
      {#if subtasks.length}
        <ul
          class="flex flex-col gap-2"
          use:sortable={{ onmove: (from, to) => (subtasks = moveItem(subtasks, from, to)) }}
        >
          {#each subtasks as sub, i (sub.id)}
            {@const meta = summary(sub)}
            <li data-sort class="rounded-xl border border-line py-1 pr-1">
              <div class="flex items-center">
                <span
                  data-handle
                  class="grid h-10 w-8 shrink-0 cursor-grab touch-none place-items-center text-muted"
                  aria-label={t('habits.editor.drag')}
                  role="img"
                >
                  <Icon name="grip" class="size-[18px]" />
                </span>
                {#if sub.emoji}<span class="pr-1 text-[18px]">{sub.emoji}</span>{/if}
                <input
                  class="min-h-10 field flex-1 border-transparent bg-transparent px-1"
                  bind:value={sub.title}
                  aria-label={t('habits.editor.step')}
                />
                <button
                  type="button"
                  class={[
                    'grid size-10 shrink-0 place-items-center rounded-full hover:text-fg',
                    detailsOpen === sub.id || meta.length ? 'text-accent' : 'text-muted',
                  ]}
                  aria-label={t('habits.editor.stepOptions')}
                  aria-expanded={detailsOpen === sub.id}
                  onclick={() => (detailsOpen = detailsOpen === sub.id ? null : sub.id)}
                >
                  <Icon name="sliders" class="size-[18px]" />
                </button>
                <button
                  type="button"
                  class="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:text-danger"
                  aria-label={t('habits.editor.removeStep')}
                  onclick={() => subtasks.splice(i, 1)}
                >
                  <Icon name="trash" class="size-[18px]" />
                </button>
              </div>
              {#if meta.length && detailsOpen !== sub.id}
                <p class="pb-1 pl-8 text-xs text-muted">{meta.join(' · ')}</p>
              {/if}
              {#if detailsOpen === sub.id}
                <div
                  class="flex flex-col gap-4 px-3 pt-2 pb-3"
                  transition:slide={{ duration: 150 }}
                >
                  <div>
                    <span class="mb-1.5 block text-xs text-muted">{t('habits.editor.emoji')}</span>
                    <EmojiPicker bind:value={sub.emoji} />
                  </div>
                  <div>
                    <span class="mb-1.5 block text-xs text-muted"
                      >{t('habits.editor.stepDays')}</span
                    >
                    <WeekdayPicker
                      bind:value={() => sub.days ?? [], (v) => (sub.days = v)}
                      weekStart={habits.settings.weekStart}
                      size="sm"
                    />
                  </div>
                  <Switch
                    checked={!!sub.optional}
                    onchange={(v) => (sub.optional = v || undefined)}
                    label={t('habits.editor.optional')}
                    hint={t('habits.editor.optionalHint')}
                  />
                  <label class="flex items-center justify-between gap-4">
                    <span>{t('habits.editor.time')}</span>
                    <input class="field w-32" type="time" bind:value={sub.time} />
                  </label>
                  {#if sub.time}
                    <label class="flex items-center justify-between gap-4">
                      <span>
                        <span class="block">{t('habits.editor.important')}</span>
                        <span class="block text-xs text-muted"
                          >{t('habits.editor.importantHint')}</span
                        >
                      </span>
                      <select
                        class="field w-36"
                        value={sub.nag ?? 0}
                        onchange={(e) => (sub.nag = Number(e.currentTarget.value) || undefined)}
                      >
                        <option value={0}>{t('habits.editor.remindNo')}</option>
                        {#each INTERVALS.slice(1) as m (m)}
                          <option value={m}>{t('habits.editor.every', { count: m })}</option>
                        {/each}
                      </select>
                    </label>
                  {/if}
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      <div class="flex gap-2">
        <input
          class="field flex-1"
          bind:value={newSubtask}
          placeholder={t('habits.editor.addStep')}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addSubtask()
            }
          }}
        />
        <button
          type="button"
          class="btn-secondary px-3"
          aria-label={t('habits.editor.addStep')}
          onclick={addSubtask}
        >
          <Icon name="plus" class="size-5" />
        </button>
      </div>
      <p class="text-xs text-muted">
        {t('habits.editor.stepsHint')}
        {#if !isNative}{t('habits.editor.androidOnly')}{/if}
      </p>
    </section>

    <label>
      <span class="label">{t('habits.editor.notes')}</span>
      <textarea
        class="min-h-20 field"
        bind:value={notes}
        placeholder={t('habits.editor.optionalPlaceholder')}></textarea>
    </label>

    <Switch
      checked={paused}
      onchange={(v) => (paused = v)}
      label={t('habits.paused')}
      hint={t('habits.editor.pausedHint')}
    />

    <div class="flex flex-wrap items-center gap-2 pt-2">
      <button type="button" class="btn-primary" onclick={() => (open = false)}>
        <Icon name="check" class="size-4" />
        {t('common.done')}
      </button>
      {#if stored}
        <button
          type="button"
          class="ml-auto btn-secondary"
          aria-label={t('common.duplicateNamed', { name: title })}
          title={t('common.duplicate')}
          onclick={duplicate}
        >
          <Icon name="copy" class="size-4" />
        </button>
        <button
          type="button"
          class="btn-danger"
          aria-label={t('common.remove', { name: title })}
          title={t('common.delete')}
          onclick={remove}
        >
          <Icon name="trash" class="size-4" />
        </button>
      {/if}
      <p class="w-full text-xs text-muted">{t('common.autosave')}</p>
    </div>
  </form>
</Sheet>
