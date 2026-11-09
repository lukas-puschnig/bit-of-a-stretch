<script lang="ts">
  import { t } from '../../lib/i18n/i18n.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import type { Lift } from '../../lib/training/types'
  import Icon from '../Icon.svelte'
  import LiftBrowser from './LiftBrowser.svelte'
  import LiftDialog from './LiftDialog.svelte'

  interface Props {
    open: boolean
    /** Replacing picks a single exercise and closes; adding collects several. */
    mode?: 'add' | 'replace'
    onpick: (lifts: Lift[]) => void
    onclose: () => void
  }

  let { open, mode = 'add', onpick, onclose }: Props = $props()

  let dialog: HTMLDialogElement | undefined = $state()
  /** Picked in order, so exercises are added in the order they were tapped. */
  let picked = $state<Lift[]>([])
  let creating = $state<string>()
  const selected = $derived(new Set(picked.map((l) => l.id)))

  $effect(() => {
    if (open && !dialog?.open) {
      picked = []
      dialog?.showModal()
    }
    if (!open && dialog?.open) dialog.close()
  })

  function toggle(lift: Lift) {
    if (mode === 'replace') {
      onpick([lift])
      onclose()
      return
    }
    picked = selected.has(lift.id) ? picked.filter((l) => l.id !== lift.id) : [...picked, lift]
  }

  function confirm() {
    if (picked.length) onpick(picked)
    onclose()
  }
</script>

<dialog
  bind:this={dialog}
  class="m-0 mx-auto h-dvh max-h-none w-full max-w-2xl bg-bg pt-safe text-fg backdrop:bg-black/60 sm:my-[5vh] sm:h-[90vh] sm:rounded-2xl sm:border sm:border-line"
  {onclose}
  aria-label={mode === 'replace' ? t('block.replace') : t('workout.addExercise')}
>
  <div class="flex h-full flex-col">
    <header class="flex h-14 shrink-0 items-center gap-2 border-b border-line/60 px-2">
      <button type="button" class="icon-btn" aria-label={t('common.close')} onclick={onclose}>
        <Icon name="close" />
      </button>
      <h2 class="flex-1 text-center text-sm font-semibold">
        {mode === 'replace' ? t('block.replace') : t('workout.addExercise')}
      </h2>
      <span class="w-11"></span>
    </header>
    <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-28">
      <LiftBrowser
        lifts={training.lifts}
        {selected}
        onselect={toggle}
        oncreate={(name) => (creating = name)}
      />
    </div>
    {#if mode === 'add' && picked.length > 0}
      <div
        class="absolute inset-x-0 bottom-0 border-t border-line/60 bg-bg/90 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur"
      >
        <button type="button" class="btn-primary w-full py-3" onclick={confirm}>
          <Icon name="plus" class="size-5" />
          {t('workout.addExercise')} ({picked.length})
        </button>
      </div>
    {/if}
  </div>
  <!-- Inside the picker so it stacks above it; a new exercise is picked right away. -->
  <LiftDialog
    lift={creating === undefined ? undefined : null}
    draftName={creating}
    onsave={toggle}
    onclose={() => (creating = undefined)}
  />
</dialog>
