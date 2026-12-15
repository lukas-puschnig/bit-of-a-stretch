<script lang="ts">
  import { onBack } from '../../lib/backButton'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { href } from '../../lib/router.svelte'
  import { library } from '../../lib/stores/library.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import { formatVolume } from '../../lib/training/actions'
  import { unlockSound } from '../../lib/training/alerts'
  import { exerciseVolume, setRecords, type Bests } from '../../lib/training/stats'
  import {
    FIELDS,
    SET_KINDS,
    type Lift,
    type SetField,
    type SetKind,
    type WorkoutExercise,
    type WorkoutSet,
  } from '../../lib/training/types'
  import {
    completeSet,
    fieldText,
    formatNumber,
    formatSeconds,
    formatSet,
    nextSet,
    parseField,
    setDefaults,
  } from '../../lib/training/workout'
  import Icon from '../Icon.svelte'
  import RestSheet from './RestSheet.svelte'
  import RpeSheet, { rpeFill, rpeText } from './RpeSheet.svelte'
  import SwipeRow from './SwipeRow.svelte'

  interface Props {
    exercise: WorkoutExercise
    lift: Lift | undefined
    /** Sets of the last time, matched by position. */
    previous: WorkoutSet[]
    /** `live` has inputs and check-offs; `plan` only the sets of a template, without values. */
    mode: 'live' | 'plan'
    first: boolean
    last: boolean
    onmove: (by: -1 | 1) => void
    onremove: () => void
    onreplace: () => void
    /** A set was checked off; restarts the set clock and the rest. */
    onsetdone?: () => void
    /** Bests before this workout; checked sets that beat them get a trophy. */
    prior?: Bests
    /** Volume of this exercise the last time, for comparison while training. */
    previousVolume?: number
  }

  let {
    exercise,
    lift,
    previous,
    mode,
    first,
    last,
    onmove,
    onremove,
    onreplace,
    onsetdone,
    prior,
    previousVolume,
  }: Props = $props()

  const tracking = $derived(lift?.tracking ?? 'weightReps')
  const live = $derived(mode === 'live')
  // A template plans no values: they always come from the last time.
  const fields = $derived(live ? FIELDS[tracking] : [])
  const rpe = $derived(live && library.settings.showRpe)
  let menuOpen = $state(false)

  /** The exercise's lasting note (e.g. machine settings), the same in every workout. */
  const savedNote = $derived(lift ? training.liftNote(lift.id) : '')
  let noteDraft = $state<string>()
  let noteField: HTMLTextAreaElement | undefined = $state()
  const noteShown = $derived(noteDraft !== undefined || savedNote !== '')

  function openNote() {
    noteDraft = savedNote
    requestAnimationFrame(() => noteField?.focus())
  }

  function saveNote() {
    if (lift && noteDraft !== undefined) void training.setLiftNote(lift.id, noteDraft)
    noteDraft = undefined
  }
  // The back gesture closes the menu or the swiped-open delete zone first.
  $effect(() => {
    if (menuOpen) return onBack(() => (menuOpen = false))
  })
  $effect(() => {
    if (swiped) return onBack(() => (swiped = undefined))
  })
  let restOpen = $state(false)
  /** Index of the set whose RPE is being chosen. */
  let rpeIndex = $state<number>()
  let rpeOpen = $state(false)

  /** Records per set, only for checked sets of a live workout. */
  const records = $derived(
    live && prior ? setRecords(exercise.sets, tracking, prior) : exercise.sets.map(() => []),
  )
  const volume = $derived(exerciseVolume(exercise, training.bodyLoad))

  /** What an empty field takes when the set is checked off; shown as its placeholder. */
  const defaults = $derived(setDefaults(exercise.sets, previous, fields))

  /** Working sets are numbered; warm-up, drop and failure sets show a letter. */
  const labels = $derived.by(() => {
    let n = 0
    return exercise.sets.map((s) =>
      s.kind === 'normal' ? String(++n) : t(`set.short.${s.kind as Exclude<SetKind, 'normal'>}`),
    )
  })

  const KIND_COLOR: Record<SetKind, string> = {
    normal: 'text-fg',
    warmup: 'text-warning',
    drop: 'text-phase-prep',
    failure: 'text-danger',
  }

  // Grid columns: set, previous, one per field, RPE, then the check-off.
  const columns = $derived(
    [
      // The inputs stay narrow; the previous values get the rest of the row.
      '1.75rem minmax(0,1fr)',
      ...fields.map(() => '3.25rem'),
      rpe && '2.25rem',
      live && '2.25rem',
    ]
      .filter(Boolean)
      .join(' '),
  )

  function setRest(value: number | undefined) {
    if (value === undefined) delete exercise.rest
    else exercise.rest = value
  }

  function setRpe(index: number | undefined, value: number | undefined) {
    const set = index === undefined ? undefined : exercise.sets[index]
    if (!set || index === undefined) return
    if (value === undefined) delete set.rpe
    else set.rpe = value
    // Rating a set means it is done: check it off, which also starts the rest.
    if (value !== undefined && live && !set.done) toggleDone(index)
  }

  /** The set row swiped open to show its delete zone. */
  let swiped = $state<{ id: string; side: -1 | 1 }>()

  function removeSet(index: number) {
    swiped = undefined
    exercise.sets.splice(index, 1)
  }

  function openRpe(index: number) {
    rpeIndex = index
    rpeOpen = true
  }

  function setField(set: WorkoutSet, field: SetField, text: string) {
    const value = parseField(field, text)
    if (value === undefined) delete set[field]
    else set[field] = value
  }

  function setKind(index: number, value: string) {
    if (value === 'remove') removeSet(index)
    else exercise.sets[index]!.kind = value as SetKind
  }

  function usePrevious(set: WorkoutSet, prev: WorkoutSet) {
    for (const field of fields) {
      if (prev[field] !== undefined) set[field] = prev[field]
    }
  }

  function toggleDone(index: number) {
    const set = exercise.sets[index]!
    if (set.done) {
      set.done = false
      delete set.doneAt
      return
    }
    unlockSound()
    exercise.sets[index] = completeSet(set, tracking, defaults[index], Date.now())
    onsetdone?.()
  }

  function menu(action: () => void) {
    menuOpen = false
    action()
  }
</script>

<svelte:window onclick={() => (menuOpen = false)} />

<article class="card">
  <header class="flex items-center gap-2 py-2 pr-1 pl-3">
    <div class="min-w-0 flex-1">
      <h3 class="truncate font-semibold text-accent">{lift?.name ?? t('block.unknown')}</h3>
      {#if live && previousVolume && volume === 0}
        <!-- Before the first set: what to beat. -->
        <p class="truncate text-xs text-muted tabular-nums">
          {t('block.lastVolume', { last: formatVolume(previousVolume) })}
        </p>
      {:else if live && previousVolume && volume > 0}
        <!-- Today's volume against last time, so the session's standing is clear. -->
        <p
          class={[
            'flex items-center gap-1 truncate text-xs tabular-nums',
            volume >= previousVolume ? 'text-success' : 'text-muted',
          ]}
        >
          <Icon name={volume >= previousVolume ? 'trendUp' : 'trendDown'} class="size-3.5" />
          {t('block.volumeVsLast', {
            today: formatVolume(volume),
            last: formatVolume(previousVolume),
          })}
        </p>
      {:else if lift}
        <p class="truncate text-xs text-muted">{t(`muscle.${lift.muscle}`)}</p>
      {/if}
    </div>
    <!-- Rest after each set of this exercise; adjustable in its own sheet. -->
    <button
      type="button"
      class={[
        'flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium tabular-nums transition-colors hover:bg-tint/10',
        exercise.rest === undefined ? 'bg-tint/5 text-muted' : 'bg-accent/12 text-accent',
      ]}
      aria-label={t('rest.exerciseLabel', { name: lift?.name ?? '' })}
      onclick={() => (restOpen = true)}
    >
      <Icon name="stopwatch" class="size-3.5" />
      {(exercise.rest ?? library.settings.restDefault) > 0
        ? formatSeconds(exercise.rest ?? library.settings.restDefault)
        : t('rest.off')}
    </button>
    <div class="relative">
      <button
        type="button"
        class="icon-btn size-9 text-muted"
        aria-label={t('block.menu', { name: lift?.name ?? '' })}
        aria-expanded={menuOpen}
        onclick={(e) => {
          e.stopPropagation()
          menuOpen = !menuOpen
        }}
      >
        <Icon name="more" class="size-5 stroke-3" />
      </button>
      {#if menuOpen}
        <div
          class="absolute top-full right-0 z-20 mt-1 flex w-52 flex-col overflow-hidden rounded-xl border border-line bg-surface-2 py-1 text-sm shadow-xl"
          role="menu"
        >
          {#if lift}
            <a
              role="menuitem"
              class="px-3 py-2 text-left hover:bg-tint/8"
              href={href({ name: 'lift-stats', id: lift.id })}>{t('block.stats')}</a
            >
          {/if}
          {#if lift && !noteShown}
            <button
              type="button"
              role="menuitem"
              class="px-3 py-2 text-left hover:bg-tint/8"
              onclick={() => menu(openNote)}>{t('block.note')}</button
            >
          {/if}
          <button
            type="button"
            role="menuitem"
            class="px-3 py-2 text-left hover:bg-tint/8 disabled:opacity-40"
            disabled={first}
            onclick={() => menu(() => onmove(-1))}>{t('block.moveUp')}</button
          >
          <button
            type="button"
            role="menuitem"
            class="px-3 py-2 text-left hover:bg-tint/8 disabled:opacity-40"
            disabled={last}
            onclick={() => menu(() => onmove(1))}>{t('block.moveDown')}</button
          >
          <button
            type="button"
            role="menuitem"
            class="px-3 py-2 text-left hover:bg-tint/8"
            onclick={() => menu(onreplace)}>{t('block.replace')}</button
          >
          <button
            type="button"
            role="menuitem"
            class="px-3 py-2 text-left text-danger hover:bg-tint/8"
            onclick={() => menu(onremove)}>{t('block.remove')}</button
          >
        </div>
      {/if}
    </div>
  </header>

  {#if lift && noteShown}
    <!-- Kept per exercise, not per workout: it shows up every time. -->
    <div class="flex items-start gap-1.5 px-3 pb-2">
      <Icon name="sliders" class="mt-2 size-3.5 shrink-0 text-muted" />
      <textarea
        bind:this={noteField}
        class="field-sizing-content min-h-8 w-full resize-none rounded-lg bg-tint/5 px-2.5 py-1.5 text-sm placeholder:text-muted/70 focus:outline-none"
        rows="1"
        placeholder={t('block.notePlaceholder')}
        aria-label={t('block.note')}
        value={noteDraft ?? savedNote}
        onfocus={() => (noteDraft ??= savedNote)}
        oninput={(e) => (noteDraft = e.currentTarget.value)}
        onblur={saveNote}></textarea>
    </div>
  {/if}

  <div class="px-1.5 pb-1.5 text-sm">
    <div
      class="grid items-center gap-1 px-1.5 pb-1 text-[11px] font-medium tracking-wide text-muted uppercase"
      style:grid-template-columns={columns}
    >
      <span class="text-center">{t('set.header')}</span>
      <span>{live ? t('set.previous') : t('set.lastTime')}</span>
      {#each fields as field (field)}
        <span class="text-center">{t(`field.${field}`)}</span>
      {/each}
      {#if rpe}<span class="text-center">{t('set.rpe')}</span>{/if}
      {#if live}<span class="grid place-items-center"><Icon name="check" class="size-4" /></span
        >{/if}
    </div>

    {#each exercise.sets as set, i (set.id)}
      {@const prev = previous[i]}
      <!-- Swipe sideways to show a red delete zone, then tap it, as in Hevy. -->
      <SwipeRow
        open={swiped?.id === set.id ? swiped.side : 0}
        onopen={(side) => (swiped = side ? { id: set.id, side } : undefined)}
        ondelete={() => removeSet(i)}
        label={t('set.deleteLabel', { n: i + 1 })}
      >
        <div
          class={[
            'grid items-center gap-1 px-1.5 py-1 transition-colors',
            set.done && 'bg-success/12',
          ]}
          style:grid-template-columns={columns}
        >
          <!-- The badge opens a native menu: set type, or delete. -->
          <label
            class="relative grid h-8 place-items-center rounded-md font-semibold tabular-nums hover:bg-tint/8 {KIND_COLOR[
              set.kind
            ]}"
          >
            {labels[i]}
            {#if set.done && records[i]?.length}
              <span
                class="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-warning text-bg"
                title={records[i]!.map((k) => t(`record.${k}`)).join(', ')}
              >
                <Icon name="trophy" class="size-2.5 stroke-3" />
                <span class="sr-only">{t('record.new')}</span>
              </span>
            {/if}
            <select
              class="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t('set.kindLabel', { n: i + 1 })}
              value={set.kind}
              onchange={(e) => setKind(i, e.currentTarget.value)}
            >
              {#each SET_KINDS as kind (kind)}
                <option value={kind}>{t(`set.kind.${kind}`)}</option>
              {/each}
              <option value="remove">{t('set.remove')}</option>
            </select>
          </label>

          {#if prev}
            {@const parts =
              tracking === 'weightReps' && prev.weight !== undefined && prev.reps !== undefined
                ? [`${formatNumber(prev.weight)} kg`, `× ${prev.reps}`]
                : [formatSet({ ...prev, rpe: undefined }, tracking) || '–']}
            <!-- Weight × reps, then "@ RPE"; wraps onto a second line rather than being cut off. -->
            <button
              type="button"
              class="flex min-w-0 flex-wrap items-baseline gap-x-1 rounded-md py-0.5 text-left text-xs leading-tight text-muted tabular-nums hover:text-fg"
              aria-label={t('set.usePrevious', { value: formatSet(prev, tracking) })}
              onclick={() => usePrevious(set, prev)}
            >
              {#each parts as part, k (k)}<span class="whitespace-nowrap">{part}</span>{/each}
              {#if prev.rpe !== undefined}
                <span class="font-medium whitespace-nowrap" style:color={rpeText(prev.rpe)}
                  >@&nbsp;{formatNumber(prev.rpe)}</span
                >
              {/if}
            </button>
          {:else}
            <span class="text-xs text-muted/60">–</span>
          {/if}

          {#each fields as field (field)}
            <input
              class={[
                'h-8 w-full min-w-0 rounded-md text-center font-semibold tabular-nums placeholder:font-normal placeholder:text-muted/60 focus:bg-surface-2 focus:ring-2 focus:ring-accent focus:outline-none',
                set.done ? 'bg-transparent' : 'bg-tint/6',
              ]}
              type="text"
              inputmode={field === 'reps' ? 'numeric' : field === 'duration' ? 'text' : 'decimal'}
              enterkeyhint="next"
              autocomplete="off"
              aria-label="{t(`field.${field}`)} {i + 1}"
              placeholder={fieldText(field, defaults[i]?.[field])}
              value={fieldText(field, set[field])}
              onchange={(e) => setField(set, field, e.currentTarget.value)}
              onfocus={(e) => e.currentTarget.select()}
            />
          {/each}

          {#if rpe}
            <button
              type="button"
              class={[
                'grid h-8 place-items-center rounded-md text-xs font-bold tabular-nums',
                set.rpe === undefined && 'font-normal text-muted/60',
                set.rpe === undefined && !set.done && 'bg-tint/6',
              ]}
              style:color={set.rpe !== undefined ? rpeText(set.rpe) : undefined}
              style:background={set.rpe !== undefined ? rpeFill(set.rpe) : undefined}
              aria-label={t('set.rpeLabel', { n: i + 1 })}
              onclick={() => openRpe(i)}
            >
              {set.rpe === undefined ? '–' : formatNumber(set.rpe)}
            </button>
          {/if}

          {#if live}
            <button
              type="button"
              class={[
                'grid size-8 place-items-center justify-self-center rounded-md transition-colors',
                set.done ? 'bg-success text-bg' : 'bg-tint/8 text-muted hover:text-fg',
              ]}
              aria-label={t('set.done', { n: i + 1 })}
              aria-pressed={set.done}
              onclick={() => toggleDone(i)}
            >
              <Icon name="check" class="size-4 stroke-3" />
            </button>
          {/if}
        </div>
      </SwipeRow>
    {/each}

    <button
      type="button"
      class="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-tint/5 py-2 text-sm font-medium text-muted transition-colors hover:bg-tint/10 hover:text-fg"
      onclick={() => exercise.sets.push(nextSet(exercise))}
    >
      <Icon name="plus" class="size-4" />
      {t('set.add')}
    </button>
  </div>
</article>

<RestSheet bind:open={restOpen} name={lift?.name ?? ''} value={exercise.rest} onpick={setRest} />

{#if rpe}
  <RpeSheet
    bind:open={rpeOpen}
    n={(rpeIndex ?? 0) + 1}
    value={rpeIndex === undefined ? undefined : exercise.sets[rpeIndex]?.rpe}
    onpick={(value) => setRpe(rpeIndex, value)}
  />
{/if}
