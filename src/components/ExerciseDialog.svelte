<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { t } from '../lib/i18n/i18n.svelte'
  import { CATEGORIES, TIMING, type Category, type Exercise } from '../lib/model/types'
  import { library } from '../lib/stores/library.svelte'
  import { AutoSaver } from '../lib/util/autosave'
  import { createId } from '../lib/util/format'
  import Icon from './Icon.svelte'
  import Stepper from './Stepper.svelte'

  interface Props {
    /** The exercise to edit, `null` for a new one, `undefined` when closed. */
    exercise: Exercise | null | undefined
    /** Prefills the name of a new exercise. */
    draftName?: string
    onclose: () => void
    onsave?: (exercise: Exercise) => void
  }

  let { exercise, draftName, onclose, onsave }: Props = $props()

  let dialog: HTMLDialogElement | undefined = $state()
  let name = $state('')
  let category = $state<Category | ''>('')
  let notes = $state('')
  let image = $state('')
  let duration = $state<number | undefined>(TIMING.duration.initial)
  let bilateral = $state(false)
  let switchTime = $state<number | undefined>()
  let reps = $state<number | undefined>(1)
  let repRest = $state<number | undefined>()
  const repeated = $derived((reps ?? 1) > 1)

  /** Switching to repetitions starts from a short hold instead of a long stretch. */
  function setReps(next: number | undefined) {
    if (!repeated && (next ?? 1) > 1 && (duration ?? 0) > TIMING.hold.initial * 2) {
      duration = TIMING.hold.initial
    }
    reps = next
  }

  $effect(() => {
    if (exercise === undefined) {
      dialog?.close()
      return
    }
    name = exercise?.name ?? draftName ?? ''
    category = exercise?.category ?? ''
    notes = exercise?.notes ?? ''
    image = exercise?.image ?? ''
    duration = exercise?.duration ?? TIMING.duration.initial
    bilateral = exercise?.bilateral ?? false
    switchTime = exercise?.switchTime
    reps = exercise?.reps ?? 1
    repRest = exercise?.repRest
    lastSaved = untrack(() => JSON.stringify(build()))
    dialog?.showModal()
  })

  // Changes to an existing exercise are saved automatically; a new one is
  // created with the button, as it may also be added to a routine right away.
  const saver = new AutoSaver()
  let lastSaved = ''

  $effect(() => {
    if (!exercise) return
    const value = build()
    const json = JSON.stringify(value)
    if (json === lastSaved || !value.name) return
    saver.schedule(async () => {
      lastSaved = json
      await library.saveExercise(value)
    })
  })

  onDestroy(() => saver.destroy())

  function close() {
    void saver.flush()
    onclose()
  }

  function build(): Exercise {
    return {
      id: exercise?.id ?? createId(name),
      name: name.trim(),
      ...(category && { category }),
      ...(notes.trim() && { notes: notes.trim() }),
      ...(image.trim() && { image: image.trim() }),
      duration: duration ?? TIMING.duration.initial,
      bilateral,
      ...(bilateral && switchTime !== undefined && { switchTime }),
      ...(repeated && { reps }),
      ...(repeated && repRest !== undefined && { repRest }),
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (exercise) return close()
    const saved = build()
    await library.saveExercise(saved)
    onsave?.(saved)
    onclose()
  }
</script>

<dialog
  bind:this={dialog}
  class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface text-fg shadow-2xl backdrop:bg-black/60"
  onclose={close}
>
  <form class="flex flex-col gap-4 p-5" onsubmit={save}>
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold">
        {exercise ? t('exercise.titleEdit') : t('exercise.titleNew')}
      </h2>
      <button type="button" class="-mr-2 icon-btn" aria-label={t('common.close')} onclick={close}>
        <Icon name="close" />
      </button>
    </div>

    <div>
      <label class="label" for="exercise-name">{t('exercise.name')}</label>
      <input id="exercise-name" class="field" bind:value={name} required maxlength="80" />
    </div>
    <div>
      <label class="label" for="exercise-category">{t('exercise.category')}</label>
      <select id="exercise-category" class="field" bind:value={category}>
        <option value="">{t('category.other')}</option>
        {#each CATEGORIES as option (option)}
          <option value={option}>{t(`category.${option}`)}</option>
        {/each}
      </select>
    </div>
    <div>
      <label class="label" for="exercise-notes">{t('exercise.notes')}</label>
      <textarea id="exercise-notes" class="field" rows="3" bind:value={notes}></textarea>
    </div>
    <div>
      <label class="label" for="exercise-image">{t('exercise.image')}</label>
      <input
        id="exercise-image"
        class="field"
        bind:value={image}
        placeholder={t('exercise.imagePlaceholder')}
      />
    </div>

    <label class="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-3">
      <input type="checkbox" class="size-5 accent-accent" bind:checked={bilateral} />
      <span>
        <span class="block font-medium">{t('exercise.bilateral')}</span>
        <span class="block text-xs text-muted">{t('exercise.bilateralHint')}</span>
      </span>
    </label>

    <div class="grid grid-cols-2 gap-3">
      <div>
        <Stepper
          label={t('exercise.reps')}
          unit="×"
          step={TIMING.reps.step}
          min={1}
          bind:value={() => reps, setReps}
        />
        <p class="mt-1 text-[11px] text-muted">{t('exercise.repsHint')}</p>
      </div>
      {#if repeated}
        <Stepper
          label={t('exercise.repRest')}
          step={TIMING.relax.step}
          fallback={TIMING.relax.initial}
          bind:value={repRest}
        />
      {/if}
      <Stepper
        label={repeated
          ? t('exercise.hold')
          : bilateral
            ? t('exercise.durationPerSide')
            : t('exercise.duration')}
        step={repeated ? TIMING.hold.step : TIMING.duration.step}
        min={repeated ? 1 : TIMING.duration.step}
        bind:value={duration}
      />
      {#if bilateral}
        <Stepper
          label={t('exercise.switch')}
          step={TIMING.switch.step}
          fallback={library.settings.defaultSwitchTime}
          bind:value={switchTime}
        />
      {/if}
    </div>

    <div class="mt-2 flex items-center justify-end gap-2">
      {#if exercise}
        <p class="mr-auto text-xs text-muted">{t('common.autosave')}</p>
        <button type="submit" class="btn-primary">{t('common.done')}</button>
      {:else}
        <button type="button" class="btn-secondary" onclick={close}>{t('common.cancel')}</button>
        <button type="submit" class="btn-primary">{t('common.create')}</button>
      {/if}
    </div>
  </form>
</dialog>
