import {
  FIELDS,
  type Lift,
  type SetField,
  type SetValues,
  type Template,
  type Tracking,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from './types'

/** Short random id; unique enough for local data. */
export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function newSet(from?: Partial<WorkoutSet>): WorkoutSet {
  const { weight, reps, duration, distance, kind = 'normal' } = from ?? {}
  return {
    id: uid(),
    kind,
    ...(weight !== undefined && { weight }),
    ...(reps !== undefined && { reps }),
    ...(duration !== undefined && { duration }),
    ...(distance !== undefined && { distance }),
    done: false,
  }
}

export function newExercise(liftId: string, sets: WorkoutSet[] = [newSet()]): WorkoutExercise {
  return { id: uid(), liftId, sets }
}

/** A new set starts empty; its defaults come from the set before (see setDefaults). */
export function nextSet(exercise: WorkoutExercise): WorkoutSet {
  const kind = exercise.sets.at(-1)?.kind
  return newSet({ kind: kind === 'drop' || kind === 'failure' ? kind : 'normal' })
}

/** The entered values of a set, without bookkeeping. */
export function valuesOf(set: Partial<WorkoutSet>): SetValues {
  const values: SetValues = {}
  for (const field of ['weight', 'reps', 'duration', 'distance'] as const) {
    if (set[field] !== undefined) values[field] = set[field]
  }
  return values
}

/**
 * What each set takes for a field left empty, shown as its placeholder:
 * the same set of the last session, else the set above.
 */
export function setDefaults(
  sets: readonly WorkoutSet[],
  previous: readonly WorkoutSet[],
  fields: readonly SetField[],
): SetValues[] {
  const result: SetValues[] = []
  sets.forEach((_, i) => {
    const above = i > 0 ? { ...result[i - 1], ...valuesOf(sets[i - 1]!) } : {}
    const values: SetValues = {}
    for (const field of fields) {
      const value = previous[i]?.[field] ?? above[field]
      if (value !== undefined) values[field] = value
    }
    result.push(values)
  })
  return result
}

/**
 * The sets of the most recent finished workout containing this lift.
 * Shown next to each set as orientation and used for empty fields.
 */
export function previousSets(
  history: readonly Workout[],
  liftId: string,
  before = Infinity,
): WorkoutSet[] {
  let best: Workout | undefined
  for (const workout of history) {
    if (workout.startedAt >= before) continue
    if (!workout.exercises.some((e) => e.liftId === liftId)) continue
    if (!best || workout.startedAt > best.startedAt) best = workout
  }
  return best?.exercises.filter((e) => e.liftId === liftId).flatMap((e) => e.sets) ?? []
}

/** Checks a set off; each field left empty takes its default, the placeholder shown. */
export function completeSet(
  set: WorkoutSet,
  tracking: Tracking,
  defaults: SetValues | undefined,
  now: number,
): WorkoutSet {
  const filled = { ...set }
  for (const field of FIELDS[tracking]) {
    if (filled[field] === undefined && defaults?.[field] !== undefined) {
      filled[field] = defaults[field]
    }
  }
  return { ...filled, done: true, doneAt: now }
}

/**
 * The rest last chosen for an exercise: as in the newest workout with it,
 * else as in a template; undefined uses the default.
 */
export function lastRest(
  history: readonly Workout[],
  templates: readonly Template[],
  liftId: string,
): number | undefined {
  let newest: { at: number; rest: number | undefined } | undefined
  for (const workout of history) {
    if (newest && workout.startedAt <= newest.at) continue
    const exercise = workout.exercises.find((e) => e.liftId === liftId)
    if (exercise) newest = { at: workout.startedAt, rest: exercise.rest }
  }
  if (newest) return newest.rest
  return templates.flatMap((t) => t.exercises).find((e) => e.liftId === liftId)?.rest
}

/** Rest after a set of this exercise, in seconds; 0 means none. */
export function restFor(exercise: WorkoutExercise, fallback: number): number {
  return exercise.rest ?? fallback
}

/**
 * Weight per rep that a set does not record, by exercise: the body weight for
 * body-weight exercises, 0 for the rest.
 */
export type BodyLoad = (liftId: string) => number

/** Kilograms moved in a checked working set; `base` is added to each rep's weight. */
export function setVolume(set: WorkoutSet, base = 0): number {
  return set.done && set.kind !== 'warmup' ? (base + (set.weight ?? 0)) * (set.reps ?? 0) : 0
}

export interface WorkoutStats {
  /** Seconds. */
  duration: number
  sets: number
  /** Kilograms moved in working sets. */
  volume: number
}

export function workoutStats(
  workout: Workout,
  now = Date.now(),
  load: BodyLoad = () => 0,
): WorkoutStats {
  let sets = 0
  let volume = 0
  for (const exercise of workout.exercises) {
    const base = load(exercise.liftId)
    for (const set of exercise.sets) {
      if (!set.done) continue
      sets++
      volume += setVolume(set, base)
    }
  }
  return {
    duration: Math.max(0, Math.floor(((workout.endedAt ?? now) - workout.startedAt) / 1000)),
    sets,
    volume,
  }
}

/** Keeps only checked sets and exercises that have any; stamps the end. */
export function finishWorkout(workout: Workout, endedAt: number): Workout {
  const rest = { ...workout }
  delete rest.lapStartedAt
  delete rest.restEndsAt
  return {
    ...rest,
    endedAt,
    exercises: workout.exercises
      .map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) }))
      .filter((e) => e.sets.length > 0),
  }
}

/** Fresh, empty sets of the same kinds: values always come from the last time. */
const planSets = (sets: readonly WorkoutSet[]) => sets.map((s) => newSet({ kind: s.kind }))

/** The exercises of a template for a workout, optionally marked as its part. */
function planExercises(template: Template, part?: string): WorkoutExercise[] {
  return template.exercises.map((e) => {
    const exercise: WorkoutExercise = { ...e, id: uid(), sets: planSets(e.sets) }
    delete exercise.templateId
    if (part) exercise.templateId = part
    return exercise
  })
}

/** Starts a workout from a template: its exercises and sets, without values. */
export function workoutFromTemplate(template: Template, now: number): Workout {
  return {
    id: uid(),
    name: template.name,
    startedAt: now,
    lapStartedAt: now,
    templateId: template.id,
    exercises: planExercises(template),
  }
}

/** The template an exercise of a workout belongs to, if any. */
export function partOf(workout: Workout, exercise: WorkoutExercise): string | undefined {
  return (
    exercise.templateId ??
    workout.templateId ??
    workout.exercises.find((e) => e.templateId)?.templateId
  )
}

/** The templates combined in a workout, in order; usually one or none. */
export function workoutParts(workout: Workout): string[] {
  const parts = workout.exercises.map((e) => partOf(workout, e))
  if (workout.templateId) parts.unshift(workout.templateId)
  return [...new Set(parts.filter((p): p is string => p !== undefined))]
}

/** Adds the exercises of another template to a workout, e.g. core after legs. */
export function combineTemplate(workout: Workout, template: Template): Workout {
  return { ...workout, exercises: [...workout.exercises, ...planExercises(template, template.id)] }
}

/**
 * Plans a template from what was actually done: exercises, set kinds and
 * rests, no values. With `part`, only the exercises of that template.
 */
export function templateFromWorkout(workout: Workout, id = uid(), part?: string): Template {
  const exercises =
    part === undefined
      ? workout.exercises
      : workout.exercises.filter((e) => partOf(workout, e) === part)
  return {
    id,
    name: workout.name,
    ...(workout.notes && { notes: workout.notes }),
    exercises: exercises.map((e) => ({
      id: uid(),
      liftId: e.liftId,
      ...(e.notes && { notes: e.notes }),
      ...(e.rest !== undefined && { rest: e.rest }),
      sets: planSets(e.sets),
    })),
  }
}

export function emptyWorkout(name: string, now: number): Workout {
  return { id: uid(), name, startedAt: now, lapStartedAt: now, exercises: [] }
}

/** "60 kg × 8", "12", "1:30", "5 km · 25:00". */
export function formatSet(set: Partial<WorkoutSet>, tracking: Tracking): string {
  const parts = FIELDS[tracking].map((f) => formatField(f, set[f])).filter(Boolean)
  const text =
    tracking === 'weightReps' && set.weight !== undefined && set.reps !== undefined
      ? `${formatNumber(set.weight)} kg × ${set.reps}`
      : parts.join(' · ')
  // The RPE follows as "@ 8".
  return set.rpe !== undefined && text ? `${text} @ ${formatNumber(set.rpe)}` : text
}

export function formatField(field: SetField, value: number | undefined): string {
  if (value === undefined) return ''
  switch (field) {
    case 'weight':
      return `${formatNumber(value)} kg`
    case 'distance':
      return `${formatNumber(value)} km`
    case 'duration':
      return formatSeconds(value)
    case 'reps':
      return String(value)
  }
}

/** Value as typed into a field: no unit, decimal comma or point as given. */
export function fieldText(field: SetField, value: number | undefined): string {
  if (value === undefined) return ''
  return field === 'duration' ? formatSeconds(value) : formatNumber(value)
}

/** Parses a field: "62,5" and "62.5" both work, durations as "1:30" or "90". */
export function parseField(field: SetField, text: string): number | undefined {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return undefined
  if (field === 'duration') {
    const parts = trimmed.split(':').map(Number)
    if (parts.some((p) => !Number.isFinite(p) || p < 0)) return undefined
    return Math.round(parts.reduce((total, p) => total * 60 + p, 0))
  }
  const value = Number(trimmed)
  if (!Number.isFinite(value) || value < 0) return undefined
  return field === 'reps' ? Math.round(value) : Math.round(value * 100) / 100
}

export function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** 75 → "1:15", 3725 → "1:02:05" */
export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** Exercise names for a summary line, e.g. on a template card. */
export function liftNames(exercises: WorkoutExercise[], lifts: ReadonlyMap<string, Lift>) {
  return exercises.map((e) => lifts.get(e.liftId)?.name ?? '?')
}
