<script lang="ts">
  import type { Snippet } from 'svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import Icon from '../Icon.svelte'

  interface Props {
    /** Which side the red zone shows on, or 0 when closed. One row at a time is open. */
    open: -1 | 0 | 1
    onopen: (side: -1 | 0 | 1) => void
    ondelete: () => void
    label: string
    children: Snippet
  }

  let { open, onopen, ondelete, label, children }: Props = $props()

  /** Width of the red zone. */
  const ZONE = 80
  /** Past this distance a swipe stays open on release. */
  const SNAP = 40

  let start: { x: number; y: number; base: number } | undefined
  let dragging = $state(false)
  let dx = $state(0)
  let moved = false

  const offset = $derived(dragging ? dx : open * ZONE)

  function down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    start = { x: e.clientX, y: e.clientY, base: open * ZONE }
    moved = false
  }

  function move(e: PointerEvent) {
    if (!start) return
    const x = e.clientX - start.x
    const y = e.clientY - start.y
    if (!dragging) {
      // Only a clearly sideways move swipes; anything else scrolls or taps.
      if (Math.abs(x) < 10 || Math.abs(x) < Math.abs(y) * 1.5) {
        if (Math.abs(y) > 10) start = undefined
        return
      }
      dragging = true
      moved = true
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    dx = Math.max(-ZONE * 1.3, Math.min(ZONE * 1.3, start.base + x))
  }

  function up() {
    if (dragging) onopen(dx <= -SNAP ? -1 : dx >= SNAP ? 1 : 0)
    dragging = false
    start = undefined
  }

  function click(e: MouseEvent) {
    // The tap that ends a swipe must not also press a button or focus a field.
    if (moved) {
      e.preventDefault()
      e.stopPropagation()
      moved = false
    } else if (open) {
      e.preventDefault()
      e.stopPropagation()
      onopen(0)
    }
  }
</script>

<div class="relative overflow-hidden rounded-lg">
  {#if offset !== 0}
    <button
      type="button"
      class={[
        'absolute inset-y-0 flex items-center bg-red-600 text-xs font-semibold text-white',
        offset > 0 ? 'left-0 justify-start pl-4' : 'right-0 justify-end pr-4',
      ]}
      style:width="{Math.max(ZONE, Math.abs(offset))}px"
      aria-label={label}
      tabindex={open ? 0 : -1}
      onclick={ondelete}
    >
      <span class="flex flex-col items-center gap-0.5">
        <Icon name="trash" class="size-4" />
        {t('set.delete')}
      </span>
    </button>
  {/if}
  <div
    class={['relative touch-pan-y bg-surface', !dragging && 'transition-transform duration-200']}
    style:transform="translateX({offset}px)"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onclickcapture={click}
    role="presentation"
  >
    {@render children()}
  </div>
</div>
