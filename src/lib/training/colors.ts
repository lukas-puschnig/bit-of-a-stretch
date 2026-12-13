import type { Template } from './types'

/**
 * Colors that tell workouts apart in the week overview and the load charts.
 * They reuse the habit accents (app.css, light and dark), ordered so that
 * neighbouring templates differ clearly.
 */
const PALETTE = [
  'himmel',
  'koralle',
  'salbei',
  'pflaume',
  'bernstein',
  'petrol',
  'fuchsia',
  'indigo',
] as const

/**
 * The color of a template id, or of a `name:` key for workouts without one.
 * Templates go by their position in the list, so the first eight never share
 * a color; other keys by a hash of the key.
 */
export function workoutColor(key: string, templates: readonly Template[]): string {
  const index = templates.findIndex((t) => t.id === key)
  const slot = index >= 0 ? index : hash(key)
  return `var(--habit-${PALETTE[slot % PALETTE.length]})`
}

function hash(text: string): number {
  let h = 0
  for (const char of text) h = (h * 31 + char.charCodeAt(0)) >>> 0
  return h
}

/**
 * A dot split into equal slices, one per color, e.g. half legs, half core.
 * Starts at the top and runs clockwise.
 */
export function slicedFill(colors: readonly string[]): string | undefined {
  if (colors.length === 0) return undefined
  if (colors.length === 1) return colors[0]
  const step = 360 / colors.length
  const stops = colors.map((c, i) => `${c} ${i * step}deg ${(i + 1) * step}deg`)
  return `conic-gradient(${stops.join(', ')})`
}
