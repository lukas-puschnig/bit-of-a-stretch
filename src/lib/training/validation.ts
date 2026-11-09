import { ValidationError } from '../model/validation'
import {
  MUSCLES,
  SET_KINDS,
  TRACKING,
  type Lift,
  type SetValues,
  type Template,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from './types'

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function object(value: unknown, path: string): Json {
  if (!isObject(value)) throw new ValidationError('validation.expectedObject', { path })
  return value
}

function text(obj: Json, key: string, path: string): string {
  const value = obj[key]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ValidationError('validation.expectedText', { path: `${path}.${key}` })
  }
  return value.trim()
}

function optionalText(obj: Json, key: string): string | undefined {
  const value = obj[key]
  return typeof value === 'string' && value.trim() ? value : undefined
}

function optionalNumber(obj: Json, key: string, path: string): number | undefined {
  const value = obj[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ValidationError('validation.expectedSeconds', { path: `${path}.${key}` })
  }
  return value
}

function list(obj: Json, key: string, path: string): unknown[] {
  const value = obj[key]
  if (!Array.isArray(value)) {
    throw new ValidationError('validation.expectedList', { path: `${path}.${key}` })
  }
  return value
}

/** Drops keys whose value is undefined so stored objects stay minimal. */
function compact<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T
}

export function parseLift(value: unknown, path = 'lift'): Lift {
  const obj = object(value, path)
  return compact({
    id: text(obj, 'id', path),
    name: text(obj, 'name', path),
    muscle: MUSCLES.find((m) => m === obj.muscle) ?? 'fullBody',
    tracking: TRACKING.find((t) => t === obj.tracking) ?? 'weightReps',
    notes: optionalText(obj, 'notes'),
    custom: obj.custom === true ? true : undefined,
  })
}

function parseValues(obj: Json, path: string): SetValues {
  return compact({
    weight: optionalNumber(obj, 'weight', path),
    reps: optionalNumber(obj, 'reps', path),
    duration: optionalNumber(obj, 'duration', path),
    distance: optionalNumber(obj, 'distance', path),
  })
}

function parseSet(value: unknown, path: string): WorkoutSet {
  const obj = object(value, path)
  return compact({
    id: text(obj, 'id', path),
    kind: SET_KINDS.find((k) => k === obj.kind) ?? 'normal',
    weight: optionalNumber(obj, 'weight', path),
    reps: optionalNumber(obj, 'reps', path),
    duration: optionalNumber(obj, 'duration', path),
    distance: optionalNumber(obj, 'distance', path),
    rpe: optionalNumber(obj, 'rpe', path),
    target: isObject(obj.target) ? parseValues(obj.target, `${path}.target`) : undefined,
    done: obj.done === true,
    doneAt: optionalNumber(obj, 'doneAt', path),
  })
}

function parseExercise(value: unknown, path: string): WorkoutExercise {
  const obj = object(value, path)
  return compact({
    id: text(obj, 'id', path),
    liftId: text(obj, 'liftId', path),
    notes: optionalText(obj, 'notes'),
    rest: optionalNumber(obj, 'rest', path),
    sets: list(obj, 'sets', path).map((s, i) => parseSet(s, `${path}.sets[${i}]`)),
  })
}

const exercises = (obj: Json, path: string) =>
  list(obj, 'exercises', path).map((e, i) => parseExercise(e, `${path}.exercises[${i}]`))

export function parseWorkout(value: unknown, path = 'workout'): Workout {
  const obj = object(value, path)
  const startedAt = optionalNumber(obj, 'startedAt', path)
  if (startedAt === undefined) {
    throw new ValidationError('validation.expectedSeconds', { path: `${path}.startedAt` })
  }
  return compact({
    id: text(obj, 'id', path),
    name: text(obj, 'name', path),
    startedAt,
    endedAt: optionalNumber(obj, 'endedAt', path),
    lapStartedAt: optionalNumber(obj, 'lapStartedAt', path),
    restEndsAt: optionalNumber(obj, 'restEndsAt', path),
    templateId: optionalText(obj, 'templateId'),
    notes: optionalText(obj, 'notes'),
    exercises: exercises(obj, path),
  })
}

export function parseTemplate(value: unknown, path = 'template'): Template {
  const obj = object(value, path)
  return compact({
    id: text(obj, 'id', path),
    name: text(obj, 'name', path),
    notes: optionalText(obj, 'notes'),
    exercises: exercises(obj, path),
  })
}

export interface TrainingData {
  lifts: Lift[]
  templates: Template[]
  workouts: Workout[]
}

/** Training data of a backup; older backups have none. */
export function parseTrainingData(value: unknown): TrainingData | undefined {
  if (!isObject(value) || !isObject(value.training)) return undefined
  const training = value.training
  return {
    lifts: list(training, 'lifts', 'training').map((l, i) => parseLift(l, `training.lifts[${i}]`)),
    templates: list(training, 'templates', 'training').map((t, i) =>
      parseTemplate(t, `training.templates[${i}]`),
    ),
    workouts: list(training, 'workouts', 'training').map((w, i) =>
      parseWorkout(w, `training.workouts[${i}]`),
    ),
  }
}
