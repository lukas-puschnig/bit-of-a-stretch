import type { MessageKey } from '../i18n/messages'
import { LOCALES, type MessageParams } from '../i18n/translate'
import { REST_ALERTS } from '../training/types'
import { migrateRestAfter } from './plan'
import {
  CATEGORIES,
  DEFAULT_SETTINGS,
  THEME_PREFERENCES,
  type Exercise,
  type Routine,
  type RoutineEntry,
  type Settings,
} from './types'

/** Carries a message key so the UI can show the error in the current language. */
export class ValidationError extends Error {
  readonly key: MessageKey
  readonly params: MessageParams

  constructor(key: MessageKey, params: MessageParams = {}) {
    super(`${key} ${JSON.stringify(params)}`)
    this.name = 'ValidationError'
    this.key = key
    this.params = params
  }
}

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

type Expected = 'Object' | 'Text' | 'Seconds' | 'List' | 'Boolean'

function fail(path: string, expected: Expected): never {
  throw new ValidationError(`validation.expected${expected}`, { path })
}

function requireString(obj: Json, key: string, path: string): string {
  const value = obj[key]
  if (typeof value !== 'string' || value.trim() === '') fail(`${path}.${key}`, 'Text')
  return value.trim()
}

function optionalString(obj: Json, key: string, path: string): string | undefined {
  const value = obj[key]
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') fail(`${path}.${key}`, 'Text')
  return value
}

function requireSeconds(obj: Json, key: string, path: string): number {
  const value = obj[key]
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(`${path}.${key}`, 'Seconds')
  }
  return Math.round(value)
}

function optionalSeconds(obj: Json, key: string, path: string): number | undefined {
  return obj[key] === undefined || obj[key] === null ? undefined : requireSeconds(obj, key, path)
}

function requireArray(obj: Json, key: string, path: string): unknown[] {
  const value = obj[key]
  if (!Array.isArray(value)) fail(`${path}.${key}`, 'List')
  return value
}

/** Drops keys whose value is undefined so stored objects stay minimal. */
function compact<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T
}

export function parseExercise(value: unknown, path = 'exercise'): Exercise {
  if (!isObject(value)) fail(path, 'Object')
  if (typeof value.bilateral !== 'boolean') fail(`${path}.bilateral`, 'Boolean')
  return compact({
    id: requireString(value, 'id', path),
    name: requireString(value, 'name', path),
    category: CATEGORIES.find((c) => c === value.category),
    notes: optionalString(value, 'notes', path),
    image: optionalString(value, 'image', path),
    duration: requireSeconds(value, 'duration', path),
    bilateral: value.bilateral,
    switchTime: optionalSeconds(value, 'switchTime', path),
    reps: optionalReps(value, 'reps', path),
    repRest: optionalSeconds(value, 'repRest', path),
  })
}

/** Counts share the seconds check; 1 means "no repetitions" and is not stored. */
function optionalReps(obj: Json, key: string, path: string): number | undefined {
  const reps = optionalSeconds(obj, key, path)
  return reps !== undefined && reps > 1 ? reps : undefined
}

function parseEntry(value: unknown, path: string): RoutineEntry & { restAfter?: number } {
  if (!isObject(value)) fail(path, 'Object')
  return compact({
    exerciseId: requireString(value, 'exerciseId', path),
    duration: optionalSeconds(value, 'duration', path),
    reps: optionalSeconds(value, 'reps', path),
    restBefore: optionalSeconds(value, 'restBefore', path),
    // Legacy field, converted to `restBefore` by `migrateRestAfter`.
    restAfter: optionalSeconds(value, 'restAfter', path),
    switchTime: optionalSeconds(value, 'switchTime', path),
    disabled: value.disabled === true ? true : undefined,
  })
}

export function parseRoutine(value: unknown, path = 'routine'): Routine {
  if (!isObject(value)) fail(path, 'Object')
  return migrateRestAfter(
    compact({
      name: requireString(value, 'name', path),
      description: optionalString(value, 'description', path),
      prepTime: requireSeconds(value, 'prepTime', path),
      restTime: requireSeconds(value, 'restTime', path),
      entries: requireArray(value, 'entries', path).map((e, i) =>
        parseEntry(e, `${path}.entries[${i}]`),
      ),
    }),
  )
}

export function parseSettings(value: unknown): Settings {
  if (!isObject(value)) return { ...DEFAULT_SETTINGS }
  return {
    audioEnabled:
      typeof value.audioEnabled === 'boolean' ? value.audioEnabled : DEFAULT_SETTINGS.audioEnabled,
    voiceEnabled:
      typeof value.voiceEnabled === 'boolean' ? value.voiceEnabled : DEFAULT_SETTINGS.voiceEnabled,
    showImages:
      typeof value.showImages === 'boolean' ? value.showImages : DEFAULT_SETTINGS.showImages,
    defaultSwitchTime:
      optionalSeconds(value, 'defaultSwitchTime', 'settings') ?? DEFAULT_SETTINGS.defaultSwitchTime,
    theme: THEME_PREFERENCES.find((t) => t === value.theme) ?? DEFAULT_SETTINGS.theme,
    language: LOCALES.find((l) => l === value.language) ?? DEFAULT_SETTINGS.language,
    restDefault: optionalSeconds(value, 'restDefault', 'settings') ?? DEFAULT_SETTINGS.restDefault,
    restAlert: REST_ALERTS.find((a) => a === value.restAlert) ?? DEFAULT_SETTINGS.restAlert,
    showRpe: typeof value.showRpe === 'boolean' ? value.showRpe : DEFAULT_SETTINGS.showRpe,
    ...(typeof value.bodyWeight === 'number' &&
      Number.isFinite(value.bodyWeight) &&
      value.bodyWeight > 0 &&
      value.bodyWeight < 500 && { bodyWeight: value.bodyWeight }),
    liftNotes: isObject(value.liftNotes)
      ? Object.fromEntries(
          Object.entries(value.liftNotes).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        )
      : {},
  }
}

function assertUnique(keys: string[], error: MessageKey) {
  const seen = new Set<string>()
  for (const key of keys) {
    if (seen.has(key)) throw new ValidationError(error, { key })
    seen.add(key)
  }
}

export interface Library {
  exercises: Exercise[]
  routines: Routine[]
}

export function parseLibrary(value: unknown): Library {
  if (!isObject(value)) fail('file', 'Object')
  const exercises = requireArray(value, 'exercises', 'file').map((e, i) =>
    parseExercise(e, `exercises[${i}]`),
  )
  const routines = requireArray(value, 'routines', 'file').map((r, i) =>
    parseRoutine(r, `routines[${i}]`),
  )
  assertUnique(
    exercises.map((e) => e.id),
    'validation.duplicateExercise',
  )
  assertUnique(
    routines.map((r) => r.name),
    'validation.duplicateRoutine',
  )
  return { exercises, routines }
}
