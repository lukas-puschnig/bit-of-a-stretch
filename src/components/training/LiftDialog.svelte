<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import {
    MUSCLES,
    TRACKING,
    type Lift,
    type Muscle,
    type Tracking,
  } from '../../lib/training/types'
  import { AutoSaver } from '../../lib/util/autosave'
  import { createId } from '../../lib/util/format'
  import Icon from '../Icon.svelte'
  import Switch from '../Switch.svelte'

  interface Props {
    /** The exercise to edit, `null` for a new one, `undefined` when closed. */
    lift: Lift | null | undefined
    /** Prefills the name of a new exercise. */
    draftName?: string
    onclose: () => void
    onsave?: (lift: Lift) => void
  }

  let { lift, draftName, onclose, onsave }: Props = $props()

  let dialog: HTMLDialogElement | undefined = $state()
  let name = $state('')
  let muscle = $state<Muscle>('chest')
  let tracking = $state<Tracking>('weightReps')
  let notes = $state('')
  let bodyWeight = $state(false)

  $effect(() => {
    if (lift === undefined) {
      dialog?.close()
      return
    }
    name = lift?.name ?? draftName ?? ''
    muscle = lift?.muscle ?? 'chest'
    tracking = lift?.tracking ?? 'weightReps'
    notes = lift?.notes ?? ''
    bodyWeight = !!lift?.bodyWeightShare
    lastSaved = untrack(() => JSON.stringify(build()))
    dialog?.showModal()
  })

  // Changes to an existing exercise are saved automatically; a new one is
  // created with the button, as it may also be picked right away.
  const saver = new AutoSaver()
  let lastSaved = ''

  $effect(() => {
    if (!lift) return
    const value = build()
    const json = JSON.stringify(value)
    if (json === lastSaved || !value.name) return
    saver.schedule(async () => {
      lastSaved = json
      await training.saveLift(value)
    })
  })

  onDestroy(() => saver.destroy())

  function close() {
    void saver.flush()
    onclose()
  }

  function build(): Lift {
    return {
      id: lift?.id ?? createId(name),
      name: name.trim(),
      muscle,
      tracking,
      // Custom exercises count all of it; the catalog knows finer shares.
      ...(tracking === 'reps' && bodyWeight && { bodyWeightShare: lift?.bodyWeightShare ?? 1 }),
      ...(notes.trim() && { notes: notes.trim() }),
      custom: true,
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (lift) return close()
    const saved = build()
    await training.saveLift(saved)
    onsave?.(saved)
    onclose()
  }
</script>

<dialog
  bind:this={dialog}
  class="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface text-fg shadow-2xl backdrop:bg-black/60"
  onclose={close}
>
  <form class="flex flex-col gap-4 p-5" onsubmit={save}>
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold">
        {lift ? t('lifts.dialogEdit') : t('lifts.dialogNew')}
      </h2>
      <button type="button" class="-mr-2 icon-btn" aria-label={t('common.close')} onclick={close}>
        <Icon name="close" />
      </button>
    </div>

    <div>
      <label class="label" for="lift-name">{t('exercise.name')}</label>
      <input id="lift-name" class="field" bind:value={name} required maxlength="80" />
    </div>
    <div>
      <label class="label" for="lift-muscle">{t('lifts.muscle')}</label>
      <select id="lift-muscle" class="field" bind:value={muscle}>
        {#each MUSCLES as option (option)}
          <option value={option}>{t(`muscle.${option}`)}</option>
        {/each}
      </select>
    </div>
    <fieldset>
      <legend class="label">{t('lifts.tracking')}</legend>
      <div class="grid grid-cols-2 gap-2">
        {#each TRACKING as option (option)}
          <label
            class={[
              'flex cursor-pointer items-center justify-center rounded-xl border px-3 py-2.5 text-center text-sm font-medium transition-colors',
              tracking === option
                ? 'border-accent bg-accent/12 text-fg'
                : 'border-line text-muted hover:text-fg',
            ]}
          >
            <input type="radio" class="sr-only" value={option} bind:group={tracking} />
            {t(`tracking.${option}`)}
          </label>
        {/each}
      </div>
    </fieldset>
    {#if tracking === 'reps'}
      <Switch
        label={t('lifts.bodyWeight')}
        hint={t('lifts.bodyWeightHint')}
        checked={bodyWeight}
        onchange={(value) => (bodyWeight = value)}
      />
    {/if}
    <div>
      <label class="label" for="lift-notes">{t('exercise.notes')}</label>
      <textarea id="lift-notes" class="field" rows="2" bind:value={notes}></textarea>
    </div>

    <div class="mt-2 flex items-center justify-end gap-2">
      {#if lift}
        <p class="mr-auto text-xs text-muted">{t('common.autosave')}</p>
        <button type="submit" class="btn-primary">{t('common.done')}</button>
      {:else}
        <button type="button" class="btn-secondary" onclick={close}>{t('common.cancel')}</button>
        <button type="submit" class="btn-primary">{t('common.create')}</button>
      {/if}
    </div>
  </form>
</dialog>
