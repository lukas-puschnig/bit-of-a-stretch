<script lang="ts">
  import Icon from '../../components/Icon.svelte'
  import PageLayout from '../../components/PageLayout.svelte'
  import ExerciseBlock from '../../components/training/ExerciseBlock.svelte'
  import LiftPicker from '../../components/training/LiftPicker.svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { router } from '../../lib/router.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import { beginWorkout } from '../../lib/training/actions'
  import type { Lift, Template } from '../../lib/training/types'
  import { newExercise, newSet, previousSets, uid } from '../../lib/training/workout'

  interface Props {
    /** Undefined when creating a new template. */
    original?: Template
  }

  let { original }: Props = $props()

  // Editing works on a copy; the store only changes on save.
  // svelte-ignore state_referenced_locally
  let draft = $state<Template>(
    original ? structuredClone($state.snapshot(original)) : { id: uid(), name: '', exercises: [] },
  )
  const pristine = JSON.stringify(draft)
  let saved = $state(false)
  const dirty = $derived(!saved && JSON.stringify(draft) !== pristine)
  let picker = $state<{ mode: 'add' | 'replace'; index?: number }>()
  let error = $state<string>()

  $effect(() => router.guardLeave(() => !dirty || confirm(t('editor.confirmLeave'))))

  function pick(lifts: Lift[]) {
    if (picker?.mode === 'replace' && picker.index !== undefined) {
      const block = draft.exercises[picker.index]!
      block.liftId = lifts[0]!.id
      block.sets = block.sets.map((s) => newSet({ kind: s.kind }))
      return
    }
    for (const lift of lifts) {
      // Plan from the last time, which is usually the starting point.
      const prev = previousSets(training.workouts, lift.id)
      const sets = prev.length ? prev.map((p) => newSet(p)) : [newSet(), newSet(), newSet()]
      draft.exercises.push(newExercise(lift.id, sets))
    }
  }

  function move(index: number, by: -1 | 1) {
    const [block] = draft.exercises.splice(index, 1)
    draft.exercises.splice(index + by, 0, block!)
  }

  function clean(): Template {
    const { notes, ...rest } = $state.snapshot(draft)
    return { ...rest, name: rest.name.trim(), ...(notes?.trim() && { notes: notes.trim() }) }
  }

  async function save(event?: SubmitEvent) {
    event?.preventDefault()
    if (!draft.name.trim()) {
      error = t('editor.errorName')
      return false
    }
    await training.saveTemplate(clean())
    saved = true
    return true
  }

  async function saveAndClose(event: SubmitEvent) {
    if (await save(event)) router.go({ name: 'training' })
  }

  async function saveAndStart() {
    if (await save()) beginWorkout(clean())
  }

  async function remove() {
    if (!original || !confirm(t('template.confirmDelete', { name: original.name }))) return
    await training.deleteTemplate(original.id)
    saved = true
    router.go({ name: 'training' })
  }
</script>

<PageLayout
  title={original ? t('template.titleEdit') : t('template.titleNew')}
  back={{ name: 'training' }}
>
  <form class="flex flex-col gap-4" onsubmit={saveAndClose}>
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
      <button type="submit" class="btn-primary">{t('common.save')}</button>
      <button type="button" class="btn-secondary" onclick={saveAndStart}>
        <Icon name="play" filled class="size-4" />
        {t('template.start')}
      </button>
      {#if original}
        <button
          type="button"
          class="ml-auto btn-danger"
          aria-label={t('common.delete')}
          onclick={remove}
        >
          <Icon name="trash" class="size-4" />
        </button>
      {/if}
    </div>
  </form>
</PageLayout>

<LiftPicker
  open={picker !== undefined}
  mode={picker?.mode}
  onpick={pick}
  onclose={() => (picker = undefined)}
/>
