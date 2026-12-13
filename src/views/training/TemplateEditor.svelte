<script lang="ts">
  import { onDestroy } from 'svelte'
  import Icon from '../../components/Icon.svelte'
  import PageLayout from '../../components/PageLayout.svelte'
  import ExerciseBlock from '../../components/training/ExerciseBlock.svelte'
  import LiftPicker from '../../components/training/LiftPicker.svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { href, router } from '../../lib/router.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import { beginWorkout } from '../../lib/training/actions'
  import type { Lift, Template } from '../../lib/training/types'
  import { lastRest, newExercise, newSet, previousSets, uid } from '../../lib/training/workout'
  import { AutoSaver } from '../../lib/util/autosave'
  import { freeName } from '../../lib/util/format'

  interface Props {
    /** Undefined when creating a new template. */
    original?: Template
  }

  let { original }: Props = $props()

  // Editing works on a copy that is saved automatically after each change.
  // A new template gets a free default name and is created on the first change.
  // svelte-ignore state_referenced_locally
  let draft = $state<Template>(
    original
      ? structuredClone($state.snapshot(original))
      : {
          id: uid(),
          name: freeName(
            t('template.titleNew'),
            training.templates.map((t) => t.name),
          ),
          exercises: [],
        },
  )
  // svelte-ignore state_referenced_locally
  let stored = $state(original !== undefined)
  let lastSaved = JSON.stringify(draft)
  let deleted = false
  let picker = $state<{ mode: 'add' | 'replace'; index?: number }>()
  let error = $state<string>()
  const saver = new AutoSaver()

  $effect(() => {
    const current = JSON.stringify(draft)
    if (current === lastSaved || deleted) return
    if (!draft.name.trim()) {
      saver.cancel()
      error = t('common.needsName')
      return
    }
    error = undefined
    const snapshot = clean()
    saver.schedule(() => persist(snapshot, current))
  })

  async function persist(snapshot: Template, serialized: string) {
    if (deleted) return
    lastSaved = serialized
    await training.saveTemplate(snapshot)
    if (!stored) {
      stored = true
      // Keep the address in step, without reloading the editor.
      history.replaceState(null, '', href({ name: 'edit-template', id: snapshot.id }))
    }
  }

  onDestroy(() => saver.destroy())

  // Only a change that cannot be saved (no name) would be lost.
  $effect(() =>
    router.guardLeave(
      () => JSON.stringify(draft) === lastSaved || confirm(t('common.leaveUnnamed')),
    ),
  )

  function pick(lifts: Lift[]) {
    if (picker?.mode === 'replace' && picker.index !== undefined) {
      const block = draft.exercises[picker.index]!
      block.liftId = lifts[0]!.id
      block.sets = block.sets.map((s) => newSet({ kind: s.kind }))
      return
    }
    for (const lift of lifts) {
      // As many sets as last time; their values always come from the last time.
      const prev = previousSets(training.workouts, lift.id)
      const sets = prev.length
        ? prev.map((p) => newSet({ kind: p.kind }))
        : [newSet(), newSet(), newSet()]
      const block = newExercise(lift.id, sets)
      const rest = lastRest(training.workouts, training.templates, lift.id)
      if (rest !== undefined) block.rest = rest
      draft.exercises.push(block)
    }
  }

  function move(index: number, by: -1 | 1) {
    const [block] = draft.exercises.splice(index, 1)
    draft.exercises.splice(index + by, 0, block!)
  }

  function clean(): Template {
    const { notes, ...rest } = $state.snapshot(draft)
    return {
      ...rest,
      name: rest.name.trim(),
      ...(notes?.trim() && { notes: notes.trim() }),
      // Templates hold no values (older ones did): only kind and number of sets.
      exercises: rest.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((s) => ({ id: s.id, kind: s.kind, done: false })),
      })),
    }
  }

  async function start() {
    if (!draft.name.trim()) return
    await saver.flush()
    beginWorkout(clean())
  }

  async function duplicate() {
    if (!stored) return
    await saver.flush()
    const copy = await training.duplicateTemplate(
      draft.id,
      t('common.copyName', { name: draft.name.trim() }),
    )
    if (copy) router.go({ name: 'edit-template', id: copy.id })
  }

  async function remove() {
    if (!stored || !confirm(t('template.confirmDelete', { name: draft.name }))) return
    deleted = true
    saver.cancel()
    lastSaved = JSON.stringify(draft)
    await training.deleteTemplate(draft.id)
    router.go({ name: 'training' })
  }
</script>

<PageLayout
  title={stored ? t('template.titleEdit') : t('template.titleNew')}
  back={{ name: 'training' }}
>
  <form class="flex flex-col gap-4" onsubmit={(e) => e.preventDefault()}>
    <section class="grid gap-3 card p-4">
      <div>
        <label class="label" for="template-name">{t('template.name')}</label>
        <input id="template-name" class="field" bind:value={draft.name} required maxlength="80" />
      </div>
      <div>
        <label class="label" for="template-notes">{t('template.notes')}</label>
        <textarea id="template-notes" class="field" rows="2" bind:value={draft.notes}></textarea>
      </div>
    </section>

    {#each draft.exercises as block, i (block.id)}
      <ExerciseBlock
        exercise={block}
        lift={training.liftById.get(block.liftId)}
        previous={previousSets(training.workouts, block.liftId)}
        mode="plan"
        first={i === 0}
        last={i === draft.exercises.length - 1}
        onmove={(by) => move(i, by)}
        onremove={() => draft.exercises.splice(i, 1)}
        onreplace={() => (picker = { mode: 'replace', index: i })}
      />
    {:else}
      <p class="card p-6 text-center text-sm text-muted">{t('template.empty')}</p>
    {/each}

    <button
      type="button"
      class="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line py-4 font-medium text-muted transition-colors hover:border-accent hover:text-accent"
      onclick={() => (picker = { mode: 'add' })}
    >
      <Icon name="plus" class="size-5" />
      {t('workout.addExercise')}
    </button>

    {#if error}
      <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>
    {/if}

    <div
      class="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-line/60 bg-bg/90 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur"
    >
      <a class="btn-primary" href={href({ name: 'training' })}>
        <Icon name="check" class="size-4" />
        {t('common.done')}
      </a>
      <button type="button" class="btn-secondary" onclick={start}>
        <Icon name="play" filled class="size-4" />
        <span class="max-sm:sr-only">{t('template.start')}</span>
      </button>
      {#if stored}
        <button
          type="button"
          class="ml-auto btn-secondary"
          aria-label={t('common.duplicateNamed', { name: draft.name })}
          title={t('common.duplicate')}
          onclick={duplicate}
        >
          <Icon name="copy" class="size-4" />
          <span class="max-sm:sr-only">{t('common.duplicate')}</span>
        </button>
        <button
          type="button"
          class="btn-danger"
          aria-label={t('common.remove', { name: draft.name })}
          title={t('common.delete')}
          onclick={remove}
        >
          <Icon name="trash" class="size-4" />
        </button>
      {/if}
      <p class="w-full text-xs text-muted">{t('common.autosave')}</p>
    </div>
  </form>
</PageLayout>

<LiftPicker
  open={picker !== undefined}
  mode={picker?.mode}
  onpick={pick}
  onclose={() => (picker = undefined)}
/>
