/**
 * Accent colors for habits. The values live in app.css as --habit-<key>, for
 * light and dark. Use them for rings, checks and dots, not for text. The keys
 * are the ones Takt stored, so imported data keeps its colors.
 */
export const HABIT_COLORS = [
  'fuchsia',
  'koralle',
  'bernstein',
  'salbei',
  'petrol',
  'himmel',
  'indigo',
  'pflaume',
] as const

export type HabitColor = (typeof HABIT_COLORS)[number]

export const DEFAULT_HABIT_COLOR: HabitColor = 'fuchsia'

export function habitColor(key: string | undefined): string {
  const known = HABIT_COLORS.find((c) => c === key) ?? DEFAULT_HABIT_COLOR
  return `var(--habit-${known})`
}

/** When all required steps are done but optional ones are still open. */
export const partialColor = (color: string) => `color-mix(in oklab, ${color} 45%, transparent)`
