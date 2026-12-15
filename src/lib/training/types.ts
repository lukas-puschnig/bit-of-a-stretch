/** Workout tracking: exercises with sets, grouped into workouts and reusable templates. */

export const MUSCLES = [
  'chest',
  'back',
  'shoulders',
  'arms',
  'legs',
  'glutes',
  'core',
  'cardio',
  'fullBody',
] as const

export type Muscle = (typeof MUSCLES)[number]

/** What a set records. */
export const TRACKING = ['weightReps', 'reps', 'duration', 'distanceDuration'] as const

export type Tracking = (typeof TRACKING)[number]

export type SetField = 'weight' | 'reps' | 'duration' | 'distance'

/** Input columns per tracking type, in display order. */
export const FIELDS: Record<Tracking, SetField[]> = {
  weightReps: ['weight', 'reps'],
  reps: ['reps'],
  duration: ['duration'],
  distanceDuration: ['distance', 'duration'],
}

export interface Lift {
  id: string
  name: string
  muscle: Muscle
  tracking: Tracking
  /**
   * Share of the body weight moved per rep, 0–1, for body-weight exercises
   * (pull-ups 1, push-ups 0.65). Unset counts no body weight in the volume.
   */
  bodyWeightShare?: number
  notes?: string
  /** True for exercises the user created; catalog exercises are not stored. */
  custom?: boolean
}

export const SET_KINDS = ['normal', 'warmup', 'drop', 'failure'] as const

export type SetKind = (typeof SET_KINDS)[number]

/** The values of a set, as far as given. */
export type SetValues = Partial<Record<SetField, number>>

/** Rate of perceived exertion, 6 (easy) to 10 (nothing left), in half steps. */
export const RPE_VALUES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const

export interface WorkoutSet {
  id: string
  kind: SetKind
  /** Kilograms. */
  weight?: number
  reps?: number
  /** Seconds. */
  duration?: number
  /** Kilometers. */
  distance?: number
  rpe?: number
  done: boolean
  /** Epoch ms when the set was checked off. */
  doneAt?: number
}

export interface WorkoutExercise {
  id: string
  liftId: string
  /**
   * The template this exercise came from, when a template was added to a
   * running workout (a combination such as legs + core). Unset, it belongs to
   * the workout's own template.
   */
  templateId?: string
  notes?: string
  /** Rest after each set in seconds; 0 turns it off, undefined uses the default. */
  rest?: number
  sets: WorkoutSet[]
}

export interface Workout {
  id: string
  name: string
  /** Epoch ms. */
  startedAt: number
  endedAt?: number
  /** Start of the silent set clock: the last checked set, or a manual reset. */
  lapStartedAt?: number
  /** End of the running rest countdown, epoch ms. */
  restEndsAt?: number
  templateId?: string
  notes?: string
  exercises: WorkoutExercise[]
}

/**
 * A planned workout: exercises, the kind and number of their sets, and rests.
 * It carries no values; those always come from the last time.
 */
export interface Template {
  id: string
  name: string
  notes?: string
  exercises: WorkoutExercise[]
}

/** How the end of a rest is signalled. Silent by default. */
export const REST_ALERTS = ['silent', 'sound', 'vibrate', 'both'] as const

export type RestAlert = (typeof REST_ALERTS)[number]

/** Rest durations offered per exercise, in seconds. */
export const REST_OPTIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300] as const
