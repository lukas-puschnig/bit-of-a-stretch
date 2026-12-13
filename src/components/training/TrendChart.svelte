<script lang="ts" module>
  export interface Point {
    x: number
    y: number
    /** Drawn in the accent, the others recede (e.g. today's workout). */
    highlight?: boolean
  }

  /** About `count` round steps covering [min, max]. */
  function ticks(min: number, max: number, count: number): number[] {
    const span = max - min || Math.abs(max) || 1
    const raw = span / count
    const mag = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) ?? raw
    const start = Math.floor(min / step) * step
    const result: number[] = []
    for (let v = start; v <= max + step * 0.999; v += step) result.push(Math.round(v * 1e6) / 1e6)
    return result.length >= 2 ? result : [start, start + step]
  }
</script>

<script lang="ts">
  /**
   * A single series over time, as a line or as bars. One series needs no
   * legend; the heading above names it. Tapping or hovering shows the value.
   */
  interface Props {
    points: Point[]
    kind?: 'line' | 'bar'
    /** Value text for the tooltip, and the axis unless `formatAxis` is given. */
    format: (y: number) => string
    /** Shorter value text for the axis, e.g. "10k kg". */
    formatAxis?: (y: number) => string
    /** Date text for the tooltip and the axis ends. */
    formatX: (x: number) => string
    label: string
    height?: number
    /** Series color; the accent by default. */
    color?: string
    /**
     * Places points by date within this range, so several charts share a time
     * axis. Without it points are spaced evenly by index.
     */
    xDomain?: [number, number]
  }

  let {
    points,
    kind = 'line',
    format,
    formatAxis = format,
    formatX,
    label,
    height = 180,
    color = 'var(--color-accent)',
    xDomain,
  }: Props = $props()

  let width = $state(320)
  let active = $state<number>()

  const domain = $derived.by(() => {
    const ys = points.map((p) => p.y)
    // Bars start at zero; a line may zoom in on its range.
    const lo = kind === 'bar' ? 0 : Math.min(...ys)
    const hi = Math.max(...ys, kind === 'bar' ? 1 : -Infinity)
    const pad = kind === 'line' && lo === hi ? Math.max(1, hi * 0.1) : 0
    const t = ticks(lo - pad, hi + pad, 3)
    return { min: t[0]!, max: t.at(-1)!, ticks: t }
  })

  const PAD = $derived({
    top: 12,
    right: 12,
    bottom: 22,
    // Room for the longest axis label, about 6px per character at 10px.
    left: 10 + 6 * Math.max(...domain.ticks.map((tick) => formatAxis(tick).length)),
  })
  const plotW = $derived(Math.max(10, width - PAD.left - PAD.right))
  const plotH = $derived(height - PAD.top - PAD.bottom)

  const y = (v: number) =>
    PAD.top + plotH - ((v - domain.min) / (domain.max - domain.min || 1)) * plotH
  /** Evenly spaced by index: sessions are what matters, not gaps between them. */
  const x = (i: number) =>
    xDomain
      ? PAD.left + (plotW * (points[i]!.x - xDomain[0])) / Math.max(1, xDomain[1] - xDomain[0])
      : kind === 'bar'
        ? PAD.left + (plotW / points.length) * (i + 0.5)
        : PAD.left + (points.length > 1 ? (plotW * i) / (points.length - 1) : plotW / 2)
  const barW = $derived(Math.max(3, Math.min(28, plotW / points.length - 2)))

  const path = $derived(
    points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(''),
  )

  function nearest(event: PointerEvent) {
    const svg = event.currentTarget as SVGSVGElement
    const px = event.clientX - svg.getBoundingClientRect().left
    let best = 0
    points.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i
    })
    active = best
  }

  function key(event: KeyboardEvent) {
    if (!points.length) return
    if (event.key === 'ArrowRight') active = Math.min(points.length - 1, (active ?? -1) + 1)
    else if (event.key === 'ArrowLeft') active = Math.max(0, (active ?? points.length) - 1)
    else if (event.key === 'Escape') active = undefined
    else return
    event.preventDefault()
  }
</script>

<figure class="relative" bind:clientWidth={width}>
  {#if points.length}
    <!-- Focusable for arrow-key exploration; the table below carries the values. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <svg
      {width}
      {height}
      role="img"
      aria-label={label}
      tabindex="0"
      class="touch-pan-y rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      onpointermove={nearest}
      onpointerdown={nearest}
      onpointerleave={(e) => e.pointerType === 'mouse' && (active = undefined)}
      onkeydown={key}
      onblur={() => (active = undefined)}
    >
      <!-- Recessive grid and axis labels. -->
      {#each domain.ticks as tick (tick)}
        <line
          x1={PAD.left}
          x2={PAD.left + plotW}
          y1={y(tick)}
          y2={y(tick)}
          class="stroke-line"
          stroke-width="1"
          stroke-dasharray={tick === domain.min ? undefined : '2 4'}
        />
        <text
          x={PAD.left - 6}
          y={y(tick)}
          text-anchor="end"
          dominant-baseline="middle"
          class="fill-muted text-[10px] tabular-nums">{formatAxis(tick)}</text
        >
      {/each}
      <text x={PAD.left} y={height - 4} class="fill-muted text-[10px]"
        >{formatX(xDomain?.[0] ?? points[0]!.x)}</text
      >
      {#if points.length > 1 || xDomain}
        <text x={PAD.left + plotW} y={height - 4} text-anchor="end" class="fill-muted text-[10px]"
          >{formatX(xDomain?.[1] ?? points.at(-1)!.x)}</text
        >
      {/if}

      {#if active !== undefined}
        <line
          x1={x(active)}
          x2={x(active)}
          y1={PAD.top}
          y2={PAD.top + plotH}
          class="stroke-muted/50"
          stroke-width="1"
        />
      {/if}

      {#if kind === 'bar'}
        {#each points as p, i (i)}
          {@const top = y(p.y)}
          {@const base = y(domain.min)}
          <!-- Rounded at the data end, square on the baseline. -->
          <path
            d="M{x(i) - barW / 2},{base}V{Math.min(base, top + 4)}q0,-4 4,-4h{barW -
              8}q4,0 4,4V{base}Z"
            style:fill={color}
            opacity={p.y > 0 ? (p.highlight || active === i ? 1 : 0.35) : 0}
          />
        {/each}
      {:else}
        <path d={path} fill="none" style:stroke={color} stroke-width="2" stroke-linejoin="round" />
        {#each points as p, i (i)}
          <circle
            cx={x(i)}
            cy={y(p.y)}
            r={active === i || p.highlight ? 5 : 3.5}
            style:fill={color}
            class="stroke-surface"
            stroke-width="2"
          />
        {/each}
      {/if}
    </svg>

    {#if active !== undefined && points[active]}
      {@const p = points[active]!}
      <div
        class="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-line bg-surface-2 px-2 py-1 text-center text-xs whitespace-nowrap shadow-lg"
        style:left="{Math.min(width - 50, Math.max(50, x(active)))}px"
        role="status"
      >
        <span class="block font-semibold tabular-nums">{format(p.y)}</span>
        <span class="block text-muted">{formatX(p.x)}</span>
      </div>
    {/if}

    <!-- The same values as a table for screen readers. -->
    <table class="sr-only">
      <caption>{label}</caption>
      <tbody>
        {#each points as p, i (i)}
          <tr><td>{formatX(p.x)}</td><td>{format(p.y)}</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}
</figure>
