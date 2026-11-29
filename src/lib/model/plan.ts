import {
  TIMING,
  type Exercise,
  type Phase,
  type Plan,
  type ResolvedEntry,
  type Routine,
  type RoutineEntry,
  type Side,
} from './types'

/** Time for one side: all repetitions with the releases between them. */
function sideDuration(duration: number, reps: number, repRest: number): number {
  return reps * duration + (reps - 1) * repRest
}

export function resolveEntry(
  entry: RoutineEntry,
  exercise: Exercise,
  routine: Routine,
  defaultSwitchTime: number,
  index: number,
): ResolvedEntry {
  const duration = entry.duration ?? exercise.duration
  const switchTime = exercise.bilateral
    ? (entry.switchTime ?? exercise.switchTime ?? defaultSwitchTime)
    : 0
  const reps = Math.max(1, entry.reps ?? exercise.reps ?? 1)
  const repRest = reps > 1 ? (exercise.repRest ?? TIMING.relax.initial) : 0
  const side = sideDuration(duration, reps, repRest)
  return {
    index,
    exercise,
    duration,
    bilateral: exercise.bilateral,
    switchTime,
    reps,
    repRest,
    restBefore: index === 0 ? 0 : (entry.restBefore ?? routine.restTime),
    totalDuration: exercise.bilateral ? 2 * side + switchTime : side,
  }
}

/** Total time of a single exercise on its own, as shown in the library. */
export function exerciseTotalDuration(exercise: Exercise, defaultSwitchTime: number): number {
  const reps = Math.max(1, exercise.reps ?? 1)
  const side = sideDuration(
    exercise.duration,
    reps,
    reps > 1 ? (exercise.repRest ?? TIMING.relax.initial) : 0,
  )
  if (!exercise.bilateral) return side
  return 2 * side + (exercise.switchTime ?? defaultSwitchTime)
}

/**
 * Flattens a routine into the sequence of phases the timer plays:
 * prep, then per entry its rest (not for the first) and work (or left, switch, right),
 * with work split into repetitions and short releases where the exercise has them.
 * Phases with zero duration are left out. Disabled entries are skipped together
 * with the rest before them.
 */
export function buildPlan(
  routine: Routine,
  exercises: ReadonlyMap<string, Exercise>,
  defaultSwitchTime: number,
): Plan {
  const entries: ResolvedEntry[] = []
  const missingExerciseIds: string[] = []

  for (const entry of routine.entries) {
    if (entry.disabled) continue
    const exercise = exercises.get(entry.exerciseId)
    if (!exercise) {
      missingExerciseIds.push(entry.exerciseId)
      continue
    }
    entries.push(resolveEntry(entry, exercise, routine, defaultSwitchTime, entries.length))
  }

  const phases: Phase[] = []
  let clock = 0
  const push = (phase: Omit<Phase, 'start'>) => {
    if (phase.duration <= 0) return
    phases.push({ ...phase, start: clock })
    clock += phase.duration
  }

  if (entries.length > 0) push({ kind: 'prep', duration: routine.prepTime, entryIndex: 0 })

  for (const entry of entries) {
    const entryIndex = entry.index
    if (entryIndex > 0) push({ kind: 'rest', duration: entry.restBefore, entryIndex })

    const side = (s?: Side) => {
      const base = { entryIndex, ...(s && { side: s }) }
      if (entry.reps === 1) {
        push({ ...base, kind: 'work', duration: entry.duration })
        return
      }
      for (let rep = 1; rep <= entry.reps; rep++) {
        if (rep > 1) push({ ...base, kind: 'relax', duration: entry.repRest, rep })
        push({ ...base, kind: 'work', duration: entry.duration, rep })
      }
    }

    if (entry.bilateral) {
      side('left')
      push({ kind: 'switch', duration: entry.switchTime, entryIndex, side: 'right' })
      side('right')
    } else {
      side()
    }
  }

  return { entries, phases, totalDuration: clock, missingExerciseIds }
}

/**
 * Older data stored the rest after an entry (`restAfter`). It now belongs to
 * the entry that follows, so it moves along when entries are reordered.
 */
export function migrateRestAfter(routine: Routine): Routine {
  const legacy = routine.entries as (RoutineEntry & { restAfter?: number })[]
  if (!legacy.some((e) => 'restAfter' in e)) return routine
  return {
    ...routine,
    entries: legacy.map(({ restAfter: _drop, ...entry }, i) => {
      const before = legacy[i - 1]?.restAfter
      return before !== undefined && entry.restBefore === undefined
        ? { ...entry, restBefore: before }
        : entry
    }),
  }
}
