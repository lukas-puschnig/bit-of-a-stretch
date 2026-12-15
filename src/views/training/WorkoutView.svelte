<script lang="ts">
  import { onDestroy } from 'svelte'
  import Icon from '../../components/Icon.svelte'
  import ExerciseBlock from '../../components/training/ExerciseBlock.svelte'
  import LiftPicker from '../../components/training/LiftPicker.svelte'
  import Sheet from '../../components/ui/Sheet.svelte'
  import { t, tc } from '../../lib/i18n/i18n.svelte'
  import { router } from '../../lib/router.svelte'
  import { library } from '../../lib/stores/library.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import { defaultWorkoutName, formatVolume } from '../../lib/training/actions'
  import { bestsBefore, previousSession } from '../../lib/training/stats'
  import type { Lift, Template, Workout, WorkoutExercise } from '../../lib/training/types'
  import {
    formatSeconds,
    lastRest,
    liftNames,
    newExercise,
    newSet,
    previousSets,
    restFor,
    workoutStats,
  } from '../../lib/training/workout'

  // Only rendered while a workout runs; edits go straight into the store.
  const workout = $derived(training.active as Workout)

  let now = $state(Date.now())
  const ticker = setInterval(() => (now = Date.now()), 1000)
  onDestroy(() => clearInterval(ticker))

  const stats = $derived(workoutStats(workout, now, training.bodyLoad))
  const lap = $derived(
    Math.max(0, Math.floor((now - (workout.lapStartedAt ?? workout.startedAt)) / 1000)),
  )
  const undone = $derived(workout.exercises.flatMap((e) => e.sets).filter((s) => !s.done).length)

  /** The first exercise with sets still to do: where the workout stands. */
  const current = $derived(workout.exercises.findIndex((e) => e.sets.some((s) => !s.done)))
  const finished = $derived(
    workout.exercises.filter((e) => e.sets.length > 0 && e.sets.every((s) => s.done)).length,
  )

  /** Scrolls an exercise to just below the sticky header. */
  function scrollToBlock(id: string) {
    const el = document.getElementById(`block-${id}`)
    if (!el) return
    const header = document.querySelector('[data-sticky-top]')?.getBoundingClientRect().bottom ?? 0
    const top = el.getBoundingClientRect().top + window.scrollY - header - 12
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }

  let picker = $state<{ mode: 'add' | 'replace'; index?: number }>()
  let finishDialog: HTMLDialogElement | undefined = $state()
  let minutes = $state(0)
  let templateChoice = $state(false)
  let combineOpen = $state(false)
  /** The templates this workout is made of; more than one when combined. */
  const parts = $derived(training.partsOf(workout))
  const partNames = $derived(parts.map((p) => p.name).join(' + '))

  function combine(template: Template) {
    combineOpen = false
    training.combine(template, defaultWorkoutName(new Date(workout.startedAt)))
  }

  /**
   * Rest countdown: total and remaining seconds. Once it has run out it keeps
   * counting into the negative (overtime) until skipped or the next set.
   */
  const rest = $derived.by(() => {
    const ends = workout.restEndsAt
    if (!ends || !workout.lapStartedAt) return undefined
    const left = Math.ceil((ends - now) / 1000)
    return {
      left,
      over: left <= 0,
      total: Math.max(1, Math.round((ends - workout.lapStartedAt) / 1000)),
    }
  })

  function resetLap() {
    workout.lapStartedAt = Date.now()
    now = Date.now()
  }

  /** A set was checked off: the set clock restarts, and the exercise's rest begins. */
  function setDone(block: WorkoutExercise) {
    resetLap()
    const seconds = restFor(block, library.settings.restDefault)
    if (seconds > 0) workout.restEndsAt = now + seconds * 1000
    else delete workout.restEndsAt
  }

  function adjustRest(by: number) {
    if (!workout.restEndsAt) return
    // In overtime, +15 starts a fresh short rest from now.
    const base = Math.max(workout.restEndsAt, Date.now())
    workout.restEndsAt = Math.max(Date.now() + 1000, base + by * 1000)
  }

  function pick(lifts: Lift[]) {
    if (picker?.mode === 'replace' && picker.index !== undefined) {
      const block = workout.exercises[picker.index]!
      // Keep the number of sets, but values of another exercise do not carry over.
      block.liftId = lifts[0]!.id
      block.sets = block.sets.map((s) => newSet({ kind: s.kind }))
      return
    }
    for (const lift of lifts) {
      const prev = previousSets(training.workouts, lift.id, workout.startedAt)
      const sets = prev.length ? prev.map((p) => newSet({ kind: p.kind })) : [newSet()]
      const block = newExercise(lift.id, sets)
      // The rest chosen for this exercise last time carries over.
      const rest = lastRest(training.workouts, training.templates, lift.id)
      if (rest !== undefined) block.rest = rest
      workout.exercises.push(block)
    }
  }

  function move(index: number, by: -1 | 1) {
    const [block] = workout.exercises.splice(index, 1)
    workout.exercises.splice(index + by, 0, block!)
  }

  function openFinish() {
    minutes = Math.max(1, Math.round(stats.duration / 60))
    templateChoice = false
    finishDialog?.showModal()
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    // A changed duration moves the end, e.g. when finishing long after the last set.
    const elapsed = Math.max(1, Math.round(stats.duration / 60))
    const chosen = Math.max(1, Math.round(minutes || elapsed))
    const endedAt = chosen === elapsed ? Date.now() : workout.startedAt + chosen * 60_000
    const done = await training.finish({ endedAt, template: templateChoice })
    finishDialog?.close()
    router.go(done ? { name: 'workout-detail', id: done.id } : { name: 'training' })
  }

  async function discard() {
    if (!confirm(t('workout.confirmDiscard'))) return
    await training.discard()
    router.go({ name: 'training' })
  }
</script>

<div class="min-h-dvh pb-[max(2rem,env(safe-area-inset-bottom))]">
  <header
    data-sticky-top
    class="sticky top-0 z-30 border-b border-line/60 bg-bg/90 pt-safe backdrop-blur"
  >
    <div class="mx-auto flex h-14 max-w-3xl items-center gap-2 px-2">
      <a class="icon-btn" href="#/training" aria-label={t('workout.minimize')}>
        <Icon name="down" />
      </a>
      <input
        class="min-w-0 flex-1 truncate rounded-lg bg-transparent px-2 py-1.5 font-semibold focus:bg-surface focus:outline-none"
        aria-label={t('workout.name')}
        bind:value={workout.name}
      />
      <button
        type="button"
        class="mr-1 btn bg-success py-2 text-bg hover:opacity-90"
        onclick={openFinish}
      >
        {t('workout.finish')}
      </button>
    </div>
    <div class="mx-auto grid max-w-3xl grid-cols-4 gap-1 px-3 pb-2 text-center">
      {#snippet stat(label: string, value: string)}
        <div class="rounded-lg py-1">
          <p class="text-[10px] font-medium tracking-wide text-muted uppercase">{label}</p>
          <p class="font-semibold tabular-nums">{value}</p>
        </div>
      {/snippet}
      {@render stat(t('workout.duration'), formatSeconds(stats.duration))}
      {@render stat(t('workout.volume'), formatVolume(stats.volume))}
      {@render stat(t('workout.sets'), String(stats.sets))}
      <button
        type="button"
        class="rounded-lg bg-accent/12 py-1 text-accent transition-colors hover:bg-accent/20"
        title={t('workout.setClockHint')}
        aria-label="{t('workout.setClock')} {formatSeconds(lap)}. {t('workout.setClockHint')}"
        onclick={resetLap}
      >
        <span
          class="flex items-center justify-center gap-1 text-[10px] font-medium tracking-wide uppercase"
        >
          <Icon name="stopwatch" class="size-3" />
          {t('workout.setClock')}
        </span>
        <span class="block font-semibold tabular-nums">{formatSeconds(lap)}</span>
      </button>
    </div>
    {#if workout.exercises.length}
      <!-- Overview: a dot per set, grouped by exercise; tap a group to jump there. -->
      <nav
        class="mx-auto flex max-w-3xl items-center gap-2 px-3 pb-2"
        aria-label={t('workout.progress')}
      >
        <div class="flex min-w-0 flex-1 items-center">
          {#each workout.exercises as block, i (block.id)}
            {@const done = block.sets.filter((s) => s.done).length}
            {@const complete = block.sets.length > 0 && done === block.sets.length}
            {#if i > 0}
              <span
                class={[
                  'h-0.5 min-w-1.5 flex-1 rounded-full',
                  complete && workout.exercises[i - 1]!.sets.every((s) => s.done)
                    ? 'bg-success/60'
                    : 'bg-line',
                ]}
              ></span>
            {/if}
            <button
              type="button"
              class={[
                'flex h-5 min-w-0 shrink items-center gap-0.75 rounded-full px-1 transition-colors',
                i === current ? 'bg-accent/15' : 'hover:bg-tint/8',
              ]}
              aria-label={t('workout.progressItem', {
                name: training.liftById.get(block.liftId)?.name ?? t('block.unknown'),
                done,
                total: block.sets.length,
              })}
              aria-current={i === current ? 'step' : undefined}
              onclick={() => scrollToBlock(block.id)}
            >
              {#each block.sets as set (set.id)}
                <span
                  class={[
                    'size-2 min-w-0.75 shrink rounded-full',
                    set.done ? 'bg-success' : i === current ? 'bg-accent/60' : 'bg-tint/20',
                  ]}
                ></span>
              {:else}
                <span class="size-2 shrink rounded-full border border-tint/30"></span>
              {/each}
            </button>
          {/each}
        </div>
        <span class="shrink-0 text-xs text-muted tabular-nums">
          {finished}/{workout.exercises.length}
        </span>
      </nav>
    {/if}
    {#if rest}
      <div class="mx-auto flex max-w-3xl items-center gap-2 px-3 pb-2" role="timer">
        <div
          class={[
            'relative h-9 min-w-0 flex-1 overflow-hidden rounded-lg transition-colors',
            rest.over ? 'bg-danger/15' : 'bg-tint/6',
          ]}
        >
          {#if !rest.over}
            <div
              class="absolute inset-y-0 left-0 bg-accent/25 transition-[width] duration-1000 ease-linear"
              style:width="{(rest.left / rest.total) * 100}%"
            ></div>
          {/if}
          <p
            class={[
              'relative flex h-full items-center gap-2 px-3 text-sm',
              rest.over && 'text-danger',
            ]}
          >
            <Icon name="stopwatch" class="size-4 {rest.over ? 'text-danger' : 'text-accent'}" />
            <span class="font-medium">{rest.over ? t('rest.over') : t('rest.label')}</span>
            <span class="ml-auto font-semibold tabular-nums">
              {rest.over ? `−${formatSeconds(-rest.left)}` : formatSeconds(rest.left)}
            </span>
          </p>
        </div>
        {#if !rest.over}
          <button
            type="button"
            class="h-9 rounded-lg bg-tint/6 px-2.5 text-sm font-medium tabular-nums hover:bg-tint/10"
            aria-label={t('rest.less')}
            onclick={() => adjustRest(-15)}>−15</button
          >
        {/if}
        <button
          type="button"
          class="h-9 rounded-lg bg-tint/6 px-2.5 text-sm font-medium tabular-nums hover:bg-tint/10"
          aria-label={t('rest.more')}
          onclick={() => adjustRest(15)}>+15</button
        >
        <button
          type="button"
          class={[
            'h-9 rounded-lg px-3 text-sm font-semibold text-white hover:opacity-90',
            rest.over ? 'bg-rose-600' : 'bg-accent',
          ]}
          onclick={() => delete workout.restEndsAt}
          >{rest.over ? t('rest.dismiss') : t('rest.skip')}</button
        >
      </div>
    {/if}
  </header>

  <main class="mx-auto flex max-w-3xl flex-col gap-3 px-3 pt-4">
    {#each workout.exercises as block, i (block.id)}
      {@const tracking = training.liftById.get(block.liftId)?.tracking ?? 'weightReps'}
      <div id="block-{block.id}">
        <ExerciseBlock
          prior={bestsBefore(training.workouts, block.liftId, tracking, workout.startedAt)}
          previousVolume={previousSession(
            training.workouts,
            block.liftId,
            tracking,
            workout.startedAt,
            training.bodyLoad,
          )?.volume}
          exercise={block}
          lift={training.liftById.get(block.liftId)}
          previous={previousSets(training.workouts, block.liftId, workout.startedAt)}
          mode="live"
          first={i === 0}
          last={i === workout.exercises.length - 1}
          onmove={(by) => move(i, by)}
          onremove={() => workout.exercises.splice(i, 1)}
          onreplace={() => (picker = { mode: 'replace', index: i })}
          onsetdone={() => setDone(block)}
        />
      </div>
    {:else}
      <p class="card p-8 text-center text-muted">{t('workout.empty')}</p>
    {/each}

    <button type="button" class="btn-primary py-3" onclick={() => (picker = { mode: 'add' })}>
      <Icon name="plus" class="size-5" />
      {t('workout.addExercise')}
    </button>
    {#if training.templates.length}
      <!-- Combine workouts, e.g. core after legs: each part still counts for its template. -->
      <button type="button" class="btn-secondary py-3" onclick={() => (combineOpen = true)}>
        <Icon name="copy" class="size-4" />
        {t('workout.addTemplate')}
      </button>
    {/if}
    <button type="button" class="btn-danger" onclick={discard}>{t('workout.discard')}</button>
  </main>
</div>

<LiftPicker
  open={picker !== undefined}
  mode={picker?.mode}
  onpick={pick}
  onclose={() => (picker = undefined)}
/>

<dialog
  bind:this={finishDialog}
  class="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface text-fg shadow-2xl backdrop:bg-black/60"
>
  <form class="flex flex-col gap-4 p-5" onsubmit={save}>
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold">{t('finish.title')}</h2>
      <button
        type="button"
        class="-mr-2 icon-btn"
        aria-label={t('common.close')}
        onclick={() => finishDialog?.close()}
      >
        <Icon name="close" />
      </button>
    </div>
    <div class="grid grid-cols-2 gap-2 text-center">
      <div class="rounded-xl bg-tint/5 p-3">
        <p class="text-xs text-muted">{t('workout.volume')}</p>
        <p class="text-lg font-bold tabular-nums">{formatVolume(stats.volume)}</p>
      </div>
      <div class="rounded-xl bg-tint/5 p-3">
        <p class="text-xs text-muted">{t('workout.sets')}</p>
        <p class="text-lg font-bold tabular-nums">{stats.sets}</p>
      </div>
    </div>
    <div>
      <label class="label" for="finish-minutes">{t('finish.duration')}</label>
      <input
        id="finish-minutes"
        class="field"
        type="number"
        min="1"
        inputmode="numeric"
        bind:value={minutes}
      />
    </div>
    {#if stats.sets === 0}
      <p class="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-warning">{t('finish.nothing')}</p>
    {:else}
      {#if undone > 0}
        <p class="text-sm text-muted">{tc('finish.undone', undone)}</p>
      {/if}
      <label class="flex items-start gap-3 rounded-xl bg-surface-2 px-3 py-3 text-sm">
        <input
          type="checkbox"
          class="mt-0.5 size-5 shrink-0 accent-accent"
          bind:checked={templateChoice}
        />
        <span>
          <span class="block">
            {parts.length === 0
              ? t('finish.createTemplate')
              : parts.length === 1
                ? t('finish.updateTemplate', { name: parts[0]!.name })
                : t('finish.updateTemplates', { names: partNames })}
          </span>
          <span class="mt-0.5 block text-xs text-muted">{t('finish.templateHint')}</span>
        </span>
      </label>
    {/if}
    <button type="submit" class="btn bg-success py-3 text-bg hover:opacity-90">
      <Icon name="flag" class="size-4" />
      {stats.sets === 0 ? t('workout.discard') : t('finish.save')}
    </button>
  </form>
</dialog>

<Sheet bind:open={combineOpen} title={t('workout.addTemplate')}>
  <p class="mb-3 text-sm text-muted">{t('workout.addTemplateHint')}</p>
  <ul class="flex flex-col gap-2">
    {#each training.templates as template (template.id)}
      {@const used = parts.some((p) => p.id === template.id)}
      <li>
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-left transition-colors hover:bg-line disabled:opacity-40"
          disabled={used}
          onclick={() => combine(template)}
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate font-medium">{template.name}</span>
            <span class="block truncate text-xs text-muted">
              {liftNames(template.exercises, training.liftById).join(', ')}
            </span>
          </span>
          <Icon name="plus" class="size-4 shrink-0 text-muted" />
        </button>
      </li>
    {/each}
  </ul>
</Sheet>
