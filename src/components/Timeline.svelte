<script lang="ts">
  import { PHASE_COLOR } from '../lib/model/phaseStyle'
  import type { Phase, PhaseKind } from '../lib/model/types'

  interface Props {
    phases: Phase[]
    totalSeconds: number
    elapsedSeconds: number
  }

  let { phases, totalSeconds, elapsedSeconds }: Props = $props()

  /** Seconds of the routine visible across the full width. */
  const VISIBLE_SECONDS = 240

  /**
   * Bar height per phase in px. Stretches are bold pills, releases between
   * repetitions and side switches slim bars, prep and rest only a hairline,
   * so the eye finds the exercises first.
   */
  const HEIGHT: Record<PhaseKind, number> = { work: 14, relax: 6, switch: 4, prep: 2, rest: 2 }

  /** Vertical center of the bars, below the exercise numbers. */
  const BAR_Y = 30

  let width = $state(0)

  // Scale so short routines still fill the width.
  const pxPerSecond = $derived(
    totalSeconds > 0 ? Math.max(width / VISIBLE_SECONDS, width / totalSeconds) : 0,
  )
  const stripWidth = $derived(totalSeconds * pxPerSecond)
  const position = $derived(elapsedSeconds * pxPerSecond)
  // Keep the marker centered while the strip scrolls; at either end the strip
  // stops and the marker travels to the screen edge instead.
  const offset = $derived(Math.min(0, Math.max(width / 2 - position, width - stripWidth)))

  /** First work phase of each exercise, labeled with the exercise number. */
  const labels = $derived(
    phases.filter(
      (p, i) =>
        p.kind === 'work' &&
        !phases.slice(0, i).some((q) => q.kind === 'work' && q.entryIndex === p.entryIndex),
    ),
  )

  const currentEntry = $derived(phases.findLast((p) => p.start <= elapsedSeconds)?.entryIndex ?? 0)

  /** Played share of a phase, 0 to 1. */
  const fill = (phase: Phase) =>
    Math.min(1, Math.max(0, (elapsedSeconds - phase.start) / phase.duration))

  // Fade the edges where the strip continues off screen.
  const mask = $derived(
    `linear-gradient(to right, ${offset < 0 ? 'transparent, black 2.5rem' : 'black, black'}, ${
      offset + stripWidth > width + 1 ? 'black calc(100% - 2.5rem), transparent' : 'black'
    })`,
  )
</script>

<div
  class="relative h-12 shrink-0 overflow-hidden"
  style:mask-image={mask}
  style:-webkit-mask-image={mask}
  bind:clientWidth={width}
  aria-hidden="true"
>
  <div
    class="absolute inset-y-0 left-0 will-change-transform"
    style="width: {stripWidth}px; transform: translateX({offset}px)"
  >
    {#each labels as phase (phase.start)}
      <span
        class={[
          'absolute top-1 text-[10px] leading-none font-semibold tabular-nums transition-colors',
          phase.entryIndex === currentEntry ? 'text-fg' : 'text-muted/70',
        ]}
        style="left: {phase.start * pxPerSecond + 2}px">{phase.entryIndex + 1}</span
      >
    {/each}

    {#each phases as phase (phase.start)}
      {@const color = PHASE_COLOR[phase.kind]}
      {@const bold = phase.kind === 'work'}
      <div
        class="absolute -translate-y-1/2"
        style="top: {BAR_Y}px; left: {phase.start * pxPerSecond}px; width: {phase.duration *
          pxPerSecond}px; padding-inline: {bold ? 1.5 : 0}px"
      >
        <!-- Track in a light tint, filled with the full color as the phase plays. -->
        <div
          class="relative overflow-hidden rounded-full"
          style="height: {HEIGHT[phase.kind]}px; background: color-mix(in oklab, {color} {bold
            ? 22
            : 45}%, transparent)"
        >
          <div
            class="absolute inset-y-0 left-0 rounded-full"
            style="width: {fill(phase) * 100}%; background: {color}"
          ></div>
        </div>
      </div>
    {/each}
  </div>

  <!-- Playhead -->
  <div
    class="absolute left-0"
    style="top: {BAR_Y}px; transform: translateX({offset + position}px) translate(-50%, -50%)"
  >
    <div
      class="h-6 w-[3px] rounded-full bg-fg shadow-[0_0_0_3px_var(--color-bg),0_0_14px_var(--color-marker)]"
    ></div>
  </div>
</div>
