<script lang="ts">
  import type { Snippet } from 'svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import Icon from '../Icon.svelte'

  interface Props {
    open: boolean
    title: string
    children: Snippet
    footer?: Snippet
    /** Called when the sheet closes, however it was closed. */
    onclose?: () => void
  }

  let { open = $bindable(), title, children, footer, onclose }: Props = $props()
  let dialog: HTMLDialogElement

  $effect(() => {
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  })
</script>

<!-- A panel from the bottom on phones, a centered dialog on larger screens. -->
<dialog
  bind:this={dialog}
  class="sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-clip rounded-t-2xl border border-line/60 bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/60 sm:m-auto sm:max-w-lg sm:rounded-2xl"
  aria-label={title}
  onclose={() => {
    open = false
    onclose?.()
  }}
  onclick={(e) => e.target === dialog && (open = false)}
>
  <div class="flex max-h-[92dvh] flex-col">
    <header class="flex items-center justify-between gap-4 border-b border-line/60 py-2 pr-2 pl-5">
      <h2 class="font-semibold">{title}</h2>
      <button
        type="button"
        class="icon-btn"
        aria-label={t('common.close')}
        onclick={() => (open = false)}
      >
        <Icon name="close" />
      </button>
    </header>
    <div class="flex-1 overflow-y-auto px-5 py-5">
      {@render children()}
    </div>
    {#if footer}
      <footer class="border-t border-line/60 px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {@render footer()}
      </footer>
    {/if}
  </div>
</dialog>

<style>
  .sheet[open] {
    animation: rise 200ms ease-out;
  }
  @keyframes rise {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
  }
</style>
