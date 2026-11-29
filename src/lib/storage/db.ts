import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Exercise, Routine, Settings } from '../model/types'
import type { HabitData } from '../habits/data'
import type { DateKey } from '../habits/date'
import type { Habit, HabitLog, HabitSettings, Todo } from '../habits/types'
import type { Lift, Template, Workout } from '../training/types'
import type { TrainingData } from '../training/validation'

interface StretchDB extends DBSchema {
  exercises: { key: string; value: Exercise }
  routines: { key: string; value: Routine }
  /** Ordering of routines and other small records. */
  meta: { key: string; value: unknown }
  /** Custom workout exercises; catalog ones come from the bundle. */
  lifts: { key: string; value: Lift }
  templates: { key: string; value: Template }
  /** Finished workouts. The running one lives in `meta`. */
  workouts: { key: string; value: Workout }
  habits: { key: string; value: Habit }
  /** One record per habit and day, keyed by `logKey`. */
  habitLogs: { key: string; value: StoredLog }
  todos: { key: string; value: Todo }
}

/** A day's log of one habit; the record carries its key parts so they can be read back. */
export interface StoredLog extends HabitLog {
  day: DateKey
  habitId: string
}

export const logKey = (day: DateKey, habitId: string) => `${day}|${habitId}`

type TrainingStore = 'lifts' | 'templates' | 'workouts'

const DB_NAME = 'bit-of-a-stretch'
const DB_VERSION = 3

const META_SETTINGS = 'settings'
const META_ROUTINE_ORDER = 'routineOrder'
const META_INITIALIZED = 'initialized'
const META_ACTIVE_WORKOUT = 'activeWorkout'
const META_TEMPLATE_ORDER = 'templateOrder'
const META_HABIT_ORDER = 'habitOrder'
const META_HABIT_SETTINGS = 'habitSettings'

let shared: Promise<Storage> | undefined

/** The app's single connection, shared by the stretching and training stores. */
export function openStorage(): Promise<Storage> {
  shared ??= Storage.open()
  return shared
}

export interface StoredData {
  exercises: Exercise[]
  routines: Routine[]
  settings: Settings | undefined
  initialized: boolean
}

export class Storage {
  private constructor(private readonly db: IDBPDatabase<StretchDB>) {}

  static async open(name = DB_NAME): Promise<Storage> {
    const db = await openDB<StretchDB>(name, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('exercises', { keyPath: 'id' })
          db.createObjectStore('routines', { keyPath: 'name' })
          db.createObjectStore('meta')
        }
        if (oldVersion < 2) {
          db.createObjectStore('lifts', { keyPath: 'id' })
          db.createObjectStore('templates', { keyPath: 'id' })
          db.createObjectStore('workouts', { keyPath: 'id' })
        }
        if (oldVersion < 3) {
          db.createObjectStore('habits', { keyPath: 'id' })
          db.createObjectStore('habitLogs')
          db.createObjectStore('todos', { keyPath: 'id' })
        }
      },
    })
    return new Storage(db)
  }

  async load(): Promise<StoredData> {
    const tx = this.db.transaction(['exercises', 'routines', 'meta'])
    const [exercises, routines, settings, order, initialized] = await Promise.all([
      tx.objectStore('exercises').getAll(),
      tx.objectStore('routines').getAll(),
      tx.objectStore('meta').get(META_SETTINGS),
      tx.objectStore('meta').get(META_ROUTINE_ORDER),
      tx.objectStore('meta').get(META_INITIALIZED),
    ])
    return {
      exercises: exercises.sort((a, b) => a.name.localeCompare(b.name)),
      routines: sortByOrder(routines, Array.isArray(order) ? order : []),
      settings: settings as Settings | undefined,
      initialized: initialized === true,
    }
  }

  /** Replaces everything in the database in one transaction. */
  async replaceAll(exercises: Exercise[], routines: Routine[], settings: Settings): Promise<void> {
    const tx = this.db.transaction(['exercises', 'routines', 'meta'], 'readwrite')
    const exerciseStore = tx.objectStore('exercises')
    const routineStore = tx.objectStore('routines')
    const meta = tx.objectStore('meta')
    await Promise.all([exerciseStore.clear(), routineStore.clear()])
    await Promise.all([
      ...exercises.map((e) => exerciseStore.put(e)),
      ...routines.map((r) => routineStore.put(r)),
      meta.put(settings, META_SETTINGS),
      meta.put(
        routines.map((r) => r.name),
        META_ROUTINE_ORDER,
      ),
      meta.put(true, META_INITIALIZED),
    ])
    await tx.done
  }

  async putExercise(exercise: Exercise): Promise<void> {
    await this.db.put('exercises', exercise)
  }

  async deleteExercise(id: string): Promise<void> {
    await this.db.delete('exercises', id)
  }

  /** Saves a routine; pass `previousName` when it was renamed. */
  async putRoutine(routine: Routine, order: string[], previousName?: string): Promise<void> {
    const tx = this.db.transaction(['routines', 'meta'], 'readwrite')
    const store = tx.objectStore('routines')
    if (previousName !== undefined && previousName !== routine.name) {
      await store.delete(previousName)
    }
    await Promise.all([store.put(routine), tx.objectStore('meta').put(order, META_ROUTINE_ORDER)])
    await tx.done
  }

  async deleteRoutine(name: string, order: string[]): Promise<void> {
    const tx = this.db.transaction(['routines', 'meta'], 'readwrite')
    await Promise.all([
      tx.objectStore('routines').delete(name),
      tx.objectStore('meta').put(order, META_ROUTINE_ORDER),
    ])
    await tx.done
  }

  async putSettings(settings: Settings): Promise<void> {
    await this.db.put('meta', settings, META_SETTINGS)
  }

  /** One-off data upgrades record here that they ran. */
  async hasFlag(name: string): Promise<boolean> {
    return (await this.db.get('meta', `flag:${name}`)) === true
  }

  async setFlag(name: string): Promise<void> {
    await this.db.put('meta', true, `flag:${name}`)
  }

  async loadTraining(): Promise<TrainingData & { active: Workout | undefined }> {
    const tx = this.db.transaction(['lifts', 'templates', 'workouts', 'meta'])
    const [lifts, templates, workouts, active, order] = await Promise.all([
      tx.objectStore('lifts').getAll(),
      tx.objectStore('templates').getAll(),
      tx.objectStore('workouts').getAll(),
      tx.objectStore('meta').get(META_ACTIVE_WORKOUT),
      tx.objectStore('meta').get(META_TEMPLATE_ORDER),
    ])
    const rank = new Map((Array.isArray(order) ? order : []).map((id, i) => [id, i]))
    return {
      lifts,
      templates: templates.sort(
        (a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity),
      ),
      workouts: workouts.sort((a, b) => b.startedAt - a.startedAt),
      active: active as Workout | undefined,
    }
  }

  async put<S extends TrainingStore>(store: S, value: StretchDB[S]['value']): Promise<void> {
    await this.db.put(store, value)
  }

  async delete(store: TrainingStore, id: string): Promise<void> {
    await this.db.delete(store, id)
  }

  async putTemplateOrder(ids: string[]): Promise<void> {
    await this.db.put('meta', ids, META_TEMPLATE_ORDER)
  }

  /** Saves or clears the running workout. */
  async putActiveWorkout(workout: Workout | undefined): Promise<void> {
    if (workout) await this.db.put('meta', workout, META_ACTIVE_WORKOUT)
    else await this.db.delete('meta', META_ACTIVE_WORKOUT)
  }

  /** Replaces all training data, e.g. from a backup. */
  async replaceTraining(data: TrainingData): Promise<void> {
    const stores = ['lifts', 'templates', 'workouts'] as const
    const tx = this.db.transaction([...stores, 'meta'], 'readwrite')
    await Promise.all(stores.map((s) => tx.objectStore(s).clear()))
    await Promise.all([
      ...data.lifts.map((l) => tx.objectStore('lifts').put(l)),
      ...data.templates.map((t) => tx.objectStore('templates').put(t)),
      ...data.workouts.map((w) => tx.objectStore('workouts').put(w)),
      tx.objectStore('meta').put(
        data.templates.map((t) => t.id),
        META_TEMPLATE_ORDER,
      ),
    ])
    await tx.done
  }

  // ── Habits ──────────────────────────────────────────────────────────────

  async loadHabits(): Promise<HabitData & { settingsStored: boolean }> {
    const tx = this.db.transaction(['habits', 'habitLogs', 'todos', 'meta'])
    const [habits, logs, todos, settings, order] = await Promise.all([
      tx.objectStore('habits').getAll(),
      tx.objectStore('habitLogs').getAll(),
      tx.objectStore('todos').getAll(),
      tx.objectStore('meta').get(META_HABIT_SETTINGS),
      tx.objectStore('meta').get(META_HABIT_ORDER),
    ])
    const rank = new Map((Array.isArray(order) ? order : []).map((id, i) => [id, i]))
    const dayLogs: HabitData['logs'] = {}
    for (const { day, habitId, done, complete } of logs) {
      ;(dayLogs[day] ??= {})[habitId] = { done, complete }
    }
    return {
      habits: habits.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)),
      logs: dayLogs,
      todos,
      settings: settings as HabitSettings,
      settingsStored: settings !== undefined,
    }
  }

  async putHabit(habit: Habit, order: string[]): Promise<void> {
    const tx = this.db.transaction(['habits', 'meta'], 'readwrite')
    await Promise.all([
      tx.objectStore('habits').put(habit),
      tx.objectStore('meta').put(order, META_HABIT_ORDER),
    ])
    await tx.done
  }

  /** Deletes a habit together with its logs. */
  async deleteHabit(id: string, order: string[], logDays: DateKey[]): Promise<void> {
    const tx = this.db.transaction(['habits', 'habitLogs', 'meta'], 'readwrite')
    await Promise.all([
      tx.objectStore('habits').delete(id),
      ...logDays.map((day) => tx.objectStore('habitLogs').delete(logKey(day, id))),
      tx.objectStore('meta').put(order, META_HABIT_ORDER),
    ])
    await tx.done
  }

  async putHabitOrder(order: string[]): Promise<void> {
    await this.db.put('meta', order, META_HABIT_ORDER)
  }

  /** Saves a day's log of a habit; an empty or missing log removes it. */
  async putHabitLog(day: DateKey, habitId: string, log: HabitLog | undefined): Promise<void> {
    const key = logKey(day, habitId)
    if (log?.done.length) await this.db.put('habitLogs', { ...log, day, habitId }, key)
    else await this.db.delete('habitLogs', key)
  }

  async putTodo(todo: Todo): Promise<void> {
    await this.db.put('todos', todo)
  }

  async deleteTodo(id: string): Promise<void> {
    await this.db.delete('todos', id)
  }

  async putHabitSettings(settings: HabitSettings): Promise<void> {
    await this.db.put('meta', settings, META_HABIT_SETTINGS)
  }

  /** Replaces all habit data, e.g. from a backup or a Takt export. */
  async replaceHabits(data: HabitData): Promise<void> {
    const stores = ['habits', 'habitLogs', 'todos'] as const
    const tx = this.db.transaction([...stores, 'meta'], 'readwrite')
    await Promise.all(stores.map((s) => tx.objectStore(s).clear()))
    const logs = Object.entries(data.logs).flatMap(([day, entries]) =>
      Object.entries(entries).map(([habitId, log]) => ({ ...log, day, habitId })),
    )
    await Promise.all([
      ...data.habits.map((h) => tx.objectStore('habits').put(h)),
      ...logs.map((l) => tx.objectStore('habitLogs').put(l, logKey(l.day, l.habitId))),
      ...data.todos.map((t) => tx.objectStore('todos').put(t)),
      tx.objectStore('meta').put(
        data.habits.map((h) => h.id),
        META_HABIT_ORDER,
      ),
      tx.objectStore('meta').put(data.settings, META_HABIT_SETTINGS),
    ])
    await tx.done
  }

  close() {
    this.db.close()
  }
}

function sortByOrder(routines: Routine[], order: unknown[]): Routine[] {
  const rank = new Map(order.map((name, i) => [name, i]))
  return routines.sort(
    (a, b) =>
      (rank.get(a.name) ?? Infinity) - (rank.get(b.name) ?? Infinity) ||
      a.name.localeCompare(b.name),
  )
}

/** Asks the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function isStoragePersisted(): Promise<boolean> {
  return (await navigator.storage?.persisted?.()) ?? false
}
