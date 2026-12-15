import type { Locale } from '../i18n/translate'
import type { RestAlert } from '../training/types'

/** All durations are whole seconds. */

/** Body regions used to group the exercise library. */
export const CATEGORIES = [
  'neck',
  'shoulders',
  'arms',
  'spine',
  'hips',
  'quads',
  'hamstrings',
  'adductors',
  'calves',
  'fullBody',
] as const

export type Category = (typeof CATEGORIES)[number]

export interface Exercise {
  id: string
  name: string
  category?: Category
  notes?: string
  /** Image URL; without it the bundled catalog image for this id is used, if any. */
  image?: string
  /**
   * Default duration; for bilateral exercises this is per side,
   * for repetitions it is the hold of a single repetition.
   */
  duration: number
  bilateral: boolean
  /** Time to switch sides; falls back to `Settings.defaultSwitchTime`. */
  switchTime?: number
  /** Repetitions (per side); 1 or unset means one continuous hold. */
  reps?: number
  /** Release between repetitions; falls back to `TIMING.relax.initial`. */
  repRest?: number
}

/** One slot in a routine. Optional fields override the referenced exercise or routine. */
export interface RoutineEntry {
  exerciseId: string
  duration?: number
  reps?: number
  /**
   * Rest before this entry; falls back to `Routine.restTime`. It belongs to the
   * entry after it, so it moves along when entries are reordered. Ignored for
   * the first entry, which is preceded by the prep time instead.
   */
  restBefore?: number
  switchTime?: number
  /** Skipped when playing, together with the rest before it; stays in the routine. */
  disabled?: boolean
}

export interface Routine {
  /** Unique, used as key. */
  name: string
  description?: string
  prepTime: number
  restTime: number
  entries: RoutineEntry[]
}

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const

export type ThemePreference = (typeof THEME_PREFERENCES)[number]

export interface Settings {
  /** Beeps and the closing gong. */
  audioEnabled: boolean
  voiceEnabled: boolean
  showImages: boolean
  defaultSwitchTime: number
  theme: ThemePreference
  language: Locale
  /** Training: default rest after a set in seconds, 0 for none. */
  restDefault: number
  restAlert: RestAlert
  showRpe: boolean
  /** Training: kilograms, counted per rep in the volume of body-weight exercises. */
  bodyWeight?: number
  /**
   * Training: lasting notes per exercise, such as the seat setting of a
   * machine. An empty note hides older notes from workouts or templates.
   */
  liftNotes: Record<string, string>
}

export const DEFAULT_SETTINGS: Settings = {
  audioEnabled: true,
  voiceEnabled: true,
  // The bundled images are placeholders for now.
  showImages: false,
  defaultSwitchTime: 9,
  theme: 'system',
  language: 'de',
  restDefault: 90,
  restAlert: 'silent',
  showRpe: true,
  liftNotes: {},
}

/** Defaults for new routines and exercises, and the step of the +/- buttons. */
export const TIMING = {
  prep: { initial: 5, step: 5 },
  rest: { initial: 12, step: 3 },
  switch: { step: 3 },
  duration: { initial: 60, step: 15 },
  /** Hold of a single repetition. */
  hold: { initial: 5, step: 1 },
  reps: { step: 1 },
  relax: { initial: 3, step: 1 },
} as const

export type Side = 'left' | 'right'

/** `relax` is the short release between two repetitions. */
export type PhaseKind = 'prep' | 'work' | 'relax' | 'switch' | 'rest'

/** An entry with all overrides and defaults applied. */
export interface ResolvedEntry {
  /** Position among the playable entries (missing exercises are dropped). */
  index: number
  exercise: Exercise
  /** Per side; per repetition when `reps` > 1. */
  duration: number
  bilateral: boolean
  switchTime: number
  /** At least 1. */
  reps: number
  repRest: number
  /** Rest before this entry; 0 for the first one. */
  restBefore: number
  /** Total time including repetitions, both sides and switch, excluding rest. */
  totalDuration: number
}

export interface Phase {
  kind: PhaseKind
  duration: number
  /** Offset from the start of the routine. */
  start: number
  /**
   * The entry this phase belongs to. For `prep` and `rest` this is the entry
   * that comes next, so the UI can announce it.
   */
  entryIndex: number
  side?: Side
  /** 1-based repetition for `work` and `relax` phases of exercises with repetitions. */
  rep?: number
}

export interface Plan {
  entries: ResolvedEntry[]
  phases: Phase[]
  totalDuration: number
  /** Exercise ids referenced by the routine but missing from the library. */
  missingExerciseIds: string[]
}
