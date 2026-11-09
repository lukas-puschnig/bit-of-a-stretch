<script lang="ts">
  import { tick, type Snippet } from 'svelte'
  import { flip } from 'svelte/animate'
  import ExercisePicker from '../components/ExercisePicker.svelte'
  import Icon from '../components/Icon.svelte'
  import PageLayout from '../components/PageLayout.svelte'
  import Stepper from '../components/Stepper.svelte'
  import { timingLabel } from '../lib/describe'
  import { t, tc } from '../lib/i18n/i18n.svelte'
  import { buildPlan, resolveEntry } from '../lib/model/plan'
  import { TIMING, type Routine, type RoutineEntry } from '../lib/model/types'
  import { router } from '../lib/router.svelte'
  import { library } from '../lib/stores/library.svelte'
  import { formatClock, formatDuration } from '../lib/util/format'

  interface Props {
    /** Undefined when creating a new routine. */
    original?: Routine
  }

  let { original }: Props = $props()

  /** Entries get a local key so Svelte can track them while reordering. */
  type EditableEntry = RoutineEntry & { key: number }
  let nextKey = 0
  const withKey = (entry: RoutineEntry): EditableEntry => ({ ...entry, key: nextKey++ })

  // Editing works on a copy; the library only changes on save.
  // svelte-ignore state_referenced_locally
  const initial = original
  let name = $state(initial?.name ?? '')
  let description = $state(initial?.description ?? '')
  let prepTime = $state<number | undefined>(initial?.prepTime ?? TIMING.prep.initial)
  let restTime = $state<number | undefined>(initial?.restTime ?? TIMING.rest.initial)
  let entries = $state<EditableEntry[]>(initial?.entries.map(withKey) ?? [])
  let pickerOpen = $state(false)
  let error = $state<string>()
  /** Key of the entry whose settings are open; one at a time keeps the list compact. */
  let expanded = $state<number>()

  const routine = $derived<Routine>({
    name: name.trim(),
    description: description.trim() || undefined,
    prepTime: prepTime ?? 0,
    restTime: restTime ?? 0,
    entries: entries.map(({ key: _key, ...entry }) => entry),
  })
  // Compared against the state on open to warn before unsaved changes get lost.
  const serialize = (r: Routine) => JSON.stringify(r)
  // svelte-ignore state_referenced_locally
  const pristine = serialize(routine)
  let saved = $state(false)
  const dirty = $derived(!saved && serialize(routine) !== pristine)

  $effect(() => router.guardLeave(() => !dirty || confirm(t('editor.confirmLeave'))))

  $effect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  })

  const switchDefault = $derived(library.settings.defaultSwitchTime)
  const plan = $derived(buildPlan(routine, library.exerciseById, switchDefault))

  /** When each playable entry starts, keyed by its position among playable entries. */
  const startTimes = $derived(
    plan.phases.reduce((starts, phase) => {
      if (phase.kind === 'work' && !starts.has(phase.entryIndex)) {
        starts.set(phase.entryIndex, phase.start)
      }
      return starts
    }, new Map<number, number>()),
  )

  // Plan entries skip missing exercises, so map editor rows to plan positions.
  const planIndex = $derived.by(() => {
    let next = 0
    return entries.map((e) => (library.exerciseById.has(e.exerciseId) ? next++ : undefined))
  })

  // ── Reordering ────────────────────────────────────────────────────────────
  // Dragging the grip moves the whole row, including the rest before it.
  // The array is reordered live as the row passes a neighbor's midpoint.

  const rows: Record<number, HTMLElement | null> = {}
  const grips: Record<number, HTMLButtonElement | null> = {}
  let drag = $state<{ key: number; dy: number }>()
  let pointerStart = 0
  let slotStart = 0
  let pointerY = 0
  let scrollFrame: number | undefined

  async function move(from: number, to: number) {
    if (to < 0 || to >= entries.length || from === to) return
    const [item] = entries.splice(from, 1)
    entries.splice(to, 0, item!)
    await tick()
  }

  function startDrag(event: PointerEvent, key: number) {
    if (event.button !== 0) return
    const row = rows[key]
    if (!row) return
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    pointerY = event.clientY
    pointerStart = event.clientY + window.scrollY
    slotStart = row.offsetTop
    drag = { key, dy: 0 }
    scrollFrame = requestAnimationFrame(autoScroll)
  }

  function onDragMove(event: PointerEvent) {
    if (!drag) return
    pointerY = event.clientY
    void follow()
  }

  /** Keeps the row under the pointer and swaps it with a neighbor it has passed. */
  async function follow() {
    if (!drag) return
    const row = rows[drag.key]
    if (!row) return
    drag.dy = pointerY + window.scrollY - pointerStart - (row.offsetTop - slotStart)
    const i = entries.findIndex((e) => e.key === drag!.key)
    const center = row.offsetTop + drag.dy + row.offsetHeight / 2
    const next = rows[entries[i + 1]?.key ?? -1]
    const prev = rows[entries[i - 1]?.key ?? -1]
    if (next && center > next.offsetTop + next.offsetHeight / 2) await move(i, i + 1)
    else if (prev && center < prev.offsetTop + prev.offsetHeight / 2) await move(i, i - 1)
    else return
    void follow()
  }

  /** Scrolls while the dragged row is held near the top or bottom edge. */
  function autoScroll() {
    if (!drag) return
    const edge = 96
    const speed =
      pointerY < edge
        ? -(edge - pointerY) / 5
        : pointerY > innerHeight - edge
          ? (pointerY - innerHeight + edge) / 5
          : 0
    if (speed) {
      window.scrollBy(0, speed)
      void follow()
    }
    scrollFrame = requestAnimationFrame(autoScroll)
  }

  function endDrag() {
    drag = undefined
    if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
    scrollFrame = undefined
  }

  async function onGripKey(event: KeyboardEvent, index: number, key: number) {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!by) return
    event.preventDefault()
    await move(index, index + by)
    grips[key]?.focus()
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (!routine.name) return (error = t('editor.errorName'))
    const clash = library.routine(routine.name)
    if (clash && routine.name !== original?.name) {
      return (error = t('editor.errorDuplicate', { name: routine.name }))
    }
    await library.saveRoutine(routine, original?.name)
    saved = true
    router.go({ name: 'home' })
  }

  async function remove() {
    if (!original || !confirm(t('editor.confirmDelete', { name: original.name }))) return
    await library.deleteRoutine(original.name)
    saved = true
    router.go({ name: 'home' })
  }
</script>

{#snippet connector()}
  <div class="mx-auto h-3 w-px bg-line" aria-hidden="true"></div>
{/snippet}

{#snippet slim(label: string, content: Snippet)}
  <div
    class="mx-auto flex w-full max-w-60 items-center gap-2 rounded-xl border border-dashed border-line py-1 pr-1 pl-3 text-xs text-muted"
  >
    <span class="flex-1 font-medium">{label}</span>
    {@render content()}
  </div>
{/snippet}

<svelte:window onpointermove={onDragMove} onpointerup={endDrag} onpointercancel={endDrag} />

<PageLayout title={original ? t('editor.titleEdit') : t('editor.titleNew')} back={{ name: 'home' }}>
  <form class="flex flex-col gap-6" onsubmit={save}>
    <section class="grid gap-4 card p-4">
      <div>
        <label class="label" for="routine-name">{t('editor.name')}</label>
        <input id="routine-name" class="field" bind:value={name} required maxlength="80" />
      </div>
      <div>
        <label class="label" for="routine-description">{t('editor.description')}</label>
        <textarea id="routine-description" class="field" rows="2" bind:value={description}
        ></textarea>
      </div>
      <div class="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr]">
        <Stepper label={t('editor.defaultRest')} step={TIMING.rest.step} bind:value={restTime} />
        <p class="text-xs text-muted sm:pt-5">{t('editor.defaultRestHint')}</p>
      </div>
    </section>

    <section>
      <div class="mb-3 flex items-baseline justify-between">
        <h2 class="text-lg font-semibold">{t('editor.sequence')}</h2>
        <span class="text-sm text-muted tabular-nums">
          {tc('count.exercises', plan.entries.length)} · {formatClock(plan.totalDuration)} min
        </span>
      </div>

      <div class="mb-1">
        {#snippet prepStepper()}
          <div class="w-32">
            <Stepper
              label={t('phase.prep')}
              hideLabel
              size="sm"
              step={TIMING.prep.step}
              bind:value={prepTime}
            />
          </div>
        {/snippet}
        {@render slim(t('editor.start'), prepStepper)}
      </div>

      <ol class={['flex flex-col', drag && 'select-none']}>
        {#each entries as entry, i (entry.key)}
          {@const exercise = library.exerciseById.get(entry.exerciseId)}
          {@const resolved = exercise && resolveEntry(entry, exercise, routine, switchDefault, i)}
          {@const start = startTimes.get(planIndex[i] ?? -1)}
          {@const label = exercise?.name ?? t('editor.missingExercise', { id: entry.exerciseId })}
          {@const dragging = drag?.key === entry.key}
          {@const open = expanded === entry.key}
          {@const repeated = (resolved?.reps ?? 1) > 1}
          <li
            bind:this={rows[entry.key]}
            animate:flip={{ duration: dragging ? 0 : 160 }}
            class={['relative', dragging && 'z-10']}
          >
            <div
              class={[!dragging && 'transition-transform duration-150']}
              style:transform={dragging ? `translateY(${drag?.dy ?? 0}px)` : undefined}
            >
              <!-- The rest belongs to the entry after it, so it travels with this row. -->
              {#if i > 0}
                {@const custom = entry.restBefore !== undefined}
                <button
                  type="button"
                  class="mx-auto flex items-center gap-1.5 px-2 py-1 text-xs text-muted hover:text-fg"
                  onclick={() => (expanded = open ? undefined : entry.key)}
                >
                  <span class="h-3 w-px bg-line" aria-hidden="true"></span>
                  <Icon name="clock" class="size-3.5" />
                  <span class={['tabular-nums', custom && 'font-medium text-accent']}>
                    {t('editor.restChip', {
                      duration: formatDuration(entry.restBefore ?? restTime ?? 0),
                    })}
                  </span>
                  <span class="h-3 w-px bg-line" aria-hidden="true"></span>
                </button>
              {:else}
                <div class="h-2"></div>
              {/if}

              <article
                class={[
                  'card transition-shadow',
                  dragging && 'shadow-xl ring-2 ring-accent/60',
                  open && 'border-accent/50',
                ]}
              >
                <div class="flex items-center gap-1 py-1.5 pr-1 pl-0.5">
                  <button
                    type="button"
                    bind:this={grips[entry.key]}
                    class="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted hover:bg-tint/5 hover:text-fg active:cursor-grabbing"
                    aria-label={t('editor.drag', { name: label })}
                    onpointerdown={(e) => startDrag(e, entry.key)}
                    onkeydown={(e) => onGripKey(e, i, entry.key)}
                  >
                    <Icon name="grip" class="size-5 stroke-3" />
                  </button>
                  <span
                    class="grid size-7 shrink-0 place-items-center rounded-full bg-phase-work/15 text-xs font-semibold text-phase-work tabular-nums"
                    >{i + 1}</span
                  >
                  <button
                    type="button"
                    class="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 pr-1 pl-2 text-left"
                    aria-expanded={open}
                    aria-label={t('editor.details', { name: label })}
                    onclick={() => (expanded = open ? undefined : entry.key)}
                  >
                    <span class="min-w-0 flex-1">
                      <span class={['block truncate font-semibold', !exercise && 'text-danger']}
                        >{label}</span
                      >
                      {#if resolved}
                        <span class="block truncate text-xs text-muted tabular-nums">
                          {#if start !== undefined}{formatClock(start)} ·{/if}
                          {timingLabel(resolved)}
                        </span>
                      {/if}
                    </span>
                    {#if resolved}
                      <span class="shrink-0 text-xs text-muted tabular-nums"
                        >{formatDuration(resolved.totalDuration)}</span
                      >
                    {/if}
                    <Icon
                      name="chevron"
                      class="size-4 shrink-0 text-muted transition-transform {open
                        ? 'rotate-90'
                        : ''}"
                    />
                  </button>
                </div>

                {#if open}
                  <div class="grid grid-cols-2 gap-3 border-t border-line/60 p-3">
                    {#if exercise && resolved}
                      <Stepper
                        label={t('editor.reps')}
                        unit="×"
                        step={TIMING.reps.step}
                        min={1}
                        fallback={exercise.reps ?? 1}
                        bind:value={entry.reps}
                      />
                      <Stepper
                        label={repeated
                          ? t('editor.hold')
                          : exercise.bilateral
                            ? t('editor.durationPerSide')
                            : t('editor.duration')}
                        step={repeated ? TIMING.hold.step : TIMING.duration.step}
                        min={repeated ? 1 : TIMING.duration.step}
                        fallback={exercise.duration}
                        bind:value={entry.duration}
                      />
                      {#if exercise.bilateral}
                        <Stepper
                          label={t('editor.switch')}
                          step={TIMING.switch.step}
                          fallback={exercise.switchTime ?? switchDefault}
                          bind:value={entry.switchTime}
                        />
                      {/if}
                    {/if}
                    {#if i > 0}
                      <Stepper
                        label={t('editor.restBefore')}
                        step={TIMING.rest.step}
                        fallback={restTime ?? 0}
                        bind:value={entry.restBefore}
                      />
                    {/if}
                    <button
                      type="button"
                      class="col-span-2 btn-danger"
                      onclick={() => {
                        entries.splice(i, 1)
                        expanded = undefined
                      }}
                    >
                      <Icon name="trash" class="size-4" />
                      {t('editor.removeEntry')}
                    </button>
                  </div>
                {/if}
              </article>
            </div>
          </li>
        {:else}
          <li>
            {@render connector()}
            <p class="card p-6 text-center text-sm text-muted">{t('editor.empty')}</p>
          </li>
        {/each}
      </ol>

      {@render connector()}
      <button
        type="button"
        class="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line py-4 font-medium text-muted transition-colors hover:border-accent hover:text-accent"
        onclick={() => (pickerOpen = true)}
      >
        <Icon name="plus" class="size-5" />
        {t('editor.addExercise')}
      </button>

      {#if entries.length > 0}
        {@render connector()}
        {#snippet total()}
          <span class="py-1.5 pr-2 font-medium tabular-nums"
            >{formatClock(plan.totalDuration)} min</span
          >
        {/snippet}
        {@render slim(t('editor.end'), total)}
      {/if}
    </section>

    {#if error}
      <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>
    {/if}

    <div
      class="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-line/60 bg-bg/90 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur"
    >
      <button type="submit" class="btn-primary">{t('common.save')}</button>
      <a class="btn-secondary" href="#/">{t('common.cancel')}</a>
      {#if original}
        <button type="button" class="ml-auto btn-danger" onclick={remove}>
          <Icon name="trash" class="size-4" />
          {t('common.delete')}
        </button>
      {/if}
    </div>
  </form>
</PageLayout>

<ExercisePicker
  open={pickerOpen}
  onpick={(exercise) => entries.push(withKey({ exerciseId: exercise.id }))}
  onclose={() => (pickerOpen = false)}
/>
