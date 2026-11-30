import type { Tracking, Workout, WorkoutExercise, WorkoutSet } from './types'
import { setVolume } from './workout'

/**
 * Progress over time, modelled on Hevy: personal records per set, sessions of
 * an exercise, and how a workout compares with earlier runs of the same one.
 */

export type RecordKind = 'weight' | 'e1rm' | 'setVolume' | 'reps' | 'duration' | 'distance'

/** Records that count for an exercise, by what it tracks. */
export const RECORD_KINDS: Record<Tracking, RecordKind[]> = {
  weightReps: ['weight', 'e1rm', 'setVolume'],
  reps: ['reps'],
  duration: ['duration'],
  distanceDuration: ['distance'],
}

export type Bests = Partial<Record<RecordKind, number>>

/** Estimated one-rep max (Epley), as Hevy shows it. */
export function e1rm(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0
  return reps === 1 ? weight : weight * (1 + reps / 30)
}

const counts = (set: WorkoutSet) => set.done && set.kind !== 'warmup'

/** What a single set achieved, for the records its exercise keeps. */
export function setBests(set: WorkoutSet, tracking: Tracking): Bests {
  if (!counts(set)) return {}
  const bests: Bests = {}
  const weight = set.weight ?? 0
  const reps = set.reps ?? 0
  for (const kind of RECORD_KINDS[tracking]) {
    const value =
      kind === 'weight'
        ? reps > 0
          ? weight
          : 0
        : kind === 'e1rm'
          ? e1rm(weight, reps)
          : kind === 'setVolume'
            ? weight * reps
            : kind === 'reps'
              ? reps
              : kind === 'duration'
                ? (set.duration ?? 0)
                : (set.distance ?? 0)
    if (value > 0) bests[kind] = value
  }
  return bests
}

export function mergeBests(a: Bests, b: Bests): Bests {
  const merged = { ...a }
  for (const [kind, value] of Object.entries(b) as [RecordKind, number][]) {
    if (value > (merged[kind] ?? 0)) merged[kind] = value
  }
  return merged
}

/** Bests of an exercise over all workouts that started before `before`. */
export function bestsBefore(
  history: readonly Workout[],
  liftId: string,
  tracking: Tracking,
  before = Infinity,
): Bests {
  let bests: Bests = {}
  for (const workout of history) {
    if (workout.startedAt >= before) continue
    for (const exercise of workout.exercises) {
      if (exercise.liftId !== liftId) continue
      for (const set of exercise.sets) bests = mergeBests(bests, setBests(set, tracking))
    }
  }
  return bests
}

/**
 * Records set by each set of an exercise in a workout, in order: a set counts
 * when it beats everything before, including earlier sets of the same workout.
 * The first time an exercise is done sets no records.
 */
export function setRecords(
  sets: readonly WorkoutSet[],
  tracking: Tracking,
  prior: Bests,
): RecordKind[][] {
  let running = { ...prior }
  return sets.map((set) => {
    const bests = setBests(set, tracking)
    const kinds = (Object.keys(bests) as RecordKind[]).filter(
      (kind) => prior[kind] !== undefined && bests[kind]! > running[kind]!,
    )
    running = mergeBests(running, bests)
    return kinds
  })
}

export function exerciseVolume(exercise: Pick<WorkoutExercise, 'sets'>): number {
  return exercise.sets.reduce((sum, s) => sum + setVolume(s), 0)
}

const totalReps = (sets: readonly WorkoutSet[]) =>
  sets.filter(counts).reduce((sum, s) => sum + (s.reps ?? 0), 0)

export interface Session {
  workoutId: string
  name: string
  date: number
  sets: WorkoutSet[]
  best: Bests
  volume: number
  reps: number
}

/** Every finished workout with this exercise, oldest first. */
export function liftSessions(
  history: readonly Workout[],
  liftId: string,
  tracking: Tracking,
): Session[] {
  const sessions: Session[] = []
  for (const workout of history) {
    const sets = workout.exercises.filter((e) => e.liftId === liftId).flatMap((e) => e.sets)
    if (!sets.length) continue
    sessions.push({
      workoutId: workout.id,
      name: workout.name,
      date: workout.startedAt,
      sets,
      best: sets.reduce<Bests>((b, s) => mergeBests(b, setBests(s, tracking)), {}),
      volume: exerciseVolume({ sets }),
      reps: totalReps(sets),
    })
  }
  return sessions.sort((a, b) => a.date - b.date)
}

/** The exercise's sets the last time before `before`, as one session. */
export function previousSession(
  history: readonly Workout[],
  liftId: string,
  tracking: Tracking,
  before: number,
): Session | undefined {
  return liftSessions(history, liftId, tracking)
    .filter((s) => s.date < before)
    .at(-1)
}

/** Earlier runs of the same workout: same template, else same name. Newest first. */
export function similarWorkouts(history: readonly Workout[], workout: Workout): Workout[] {
  const name = workout.name.trim().toLowerCase()
  return history
    .filter(
      (w) =>
        w.id !== workout.id &&
        w.startedAt < workout.startedAt &&
        (workout.templateId
          ? w.templateId === workout.templateId
          : w.name.trim().toLowerCase() === name),
    )
    .sort((a, b) => b.startedAt - a.startedAt)
}

export interface WorkoutComparison {
  volume: number
  /** The run before, if any. */
  previous?: { volume: number; date: number }
  /** Average volume of up to the last five runs before. */
  average?: number
  /** 1 = highest volume of all runs including this one. */
  rank: number
  runs: number
  /** Up to `limit` runs, oldest first, this one last. */
  series: { id: string; date: number; volume: number; current: boolean }[]
}

const workoutVolume = (w: Workout) => w.exercises.reduce((sum, e) => sum + exerciseVolume(e), 0)

export function compareWorkout(
  workout: Workout,
  history: readonly Workout[],
  limit = 10,
): WorkoutComparison {
  const earlier = similarWorkouts(history, workout)
  const volume = workoutVolume(workout)
  const volumes = earlier.map(workoutVolume)
  const recent = volumes.slice(0, 5)
  return {
    volume,
    ...(earlier[0] && { previous: { volume: volumes[0]!, date: earlier[0].startedAt } }),
    ...(recent.length && { average: recent.reduce((a, b) => a + b, 0) / recent.length }),
    rank: 1 + volumes.filter((v) => v > volume).length,
    runs: earlier.length + 1,
    series: [
      ...earlier
        .slice(0, limit - 1)
        .reverse()
        .map((w, i, list) => ({
          id: w.id,
          date: w.startedAt,
          volume: volumes[list.length - 1 - i]!,
          current: false,
        })),
      { id: workout.id, date: workout.startedAt, volume, current: true },
    ],
  }
}

/** Relative change, e.g. 0.12 for +12 %; undefined without a base. */
export function change(value: number, base: number | undefined): number | undefined {
  return base ? (value - base) / base : undefined
}

export interface WeekVolume {
  start: number
  volume: number
  workouts: number
}

/** Volume and number of workouts per week (Monday first), the last `weeks` weeks. */
export function weeklyVolume(
  history: readonly Workout[],
  weeks: number,
  now = Date.now(),
): WeekVolume[] {
  const monday = new Date(now)
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const starts = Array.from({ length: weeks }, (_, i) => {
    const d = new Date(monday)
    d.setDate(d.getDate() - 7 * (weeks - 1 - i))
    return d.getTime()
  })
  const result = starts.map((start) => ({ start, volume: 0, workouts: 0 }))
  for (const workout of history) {
    const index = starts.findLastIndex((s) => workout.startedAt >= s)
    if (index < 0) continue
    // Past the current week (clock changes aside) nothing counts.
    if (index === weeks - 1 && workout.startedAt >= starts[index]! + 8 * 864e5) continue
    result[index]!.volume += workoutVolume(workout)
    result[index]!.workouts++
  }
  return result
}
