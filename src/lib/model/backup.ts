import { parseHabitData, type HabitData } from '../habits/data'
import { parseTrainingData, type TrainingData } from '../training/validation'
import type { Exercise, Routine, Settings } from './types'
import { parseLibrary, parseSettings, ValidationError, type Library } from './validation'

export const BACKUP_FORMAT = 'bit-of-a-stretch'
/** 2 added workout tracking (`training`), 3 habits and todos (`habits`). */
export const BACKUP_VERSION = 3

export interface Backup extends Library {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  settings: Settings
  /** Missing in backups made before workout tracking existed. */
  training?: TrainingData
  /** Missing in backups made before habits existed. */
  habits?: HabitData
}

export function createBackup(
  exercises: Exercise[],
  routines: Routine[],
  settings: Settings,
  now = new Date(),
  training?: TrainingData,
  habits?: HabitData,
): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    settings,
    exercises,
    routines,
    ...(training && { training }),
    ...(habits && { habits }),
  }
}

export function parseBackup(text: string): Backup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ValidationError('validation.notJson')
  }
  if (typeof raw !== 'object' || raw === null || (raw as Backup).format !== BACKUP_FORMAT) {
    throw new ValidationError('validation.notBackup')
  }
  const { version, exportedAt, settings } = raw as Partial<Backup>
  if (typeof version !== 'number' || version > BACKUP_VERSION) {
    throw new ValidationError('validation.newerVersion')
  }
  const training = parseTrainingData(raw)
  const habits = parseHabitData((raw as { habits?: unknown }).habits)
  return {
    format: BACKUP_FORMAT,
    version,
    exportedAt: typeof exportedAt === 'string' ? exportedAt : '',
    settings: parseSettings(settings),
    ...parseLibrary(raw),
    ...(training && { training }),
    ...(habits && { habits }),
  }
}

/** Upserts `incoming` into `current`, keyed by `key`; existing order is kept. */
export function mergeBy<T>(current: T[], incoming: T[], key: (item: T) => string): T[] {
  const byKey = new Map(incoming.map((item) => [key(item), item]))
  const merged = current.map((item) => byKey.get(key(item)) ?? item)
  const existing = new Set(current.map(key))
  return [...merged, ...incoming.filter((item) => !existing.has(key(item)))]
}
