import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from 'idb'
import { parseHabitData, type HabitData } from '../habits/data'
import type { DateKey } from '../habits/date'
import type { Habit, HabitLog, HabitSettings, Todo } from '../habits/types'
import type { Exercise, Routine, Settings } from '../model/types'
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
  /** Records changed on this device that the sync has not sent yet. */
  outbox: { key: string; value: OutboxEntry }
}

/** A day's log of one habit; the record carries its key parts so they can be read back. */
export interface StoredLog extends HabitLog {
  day: DateKey
  habitId: string
}

export const logKey = (day: DateKey, habitId: string) => `${day}|${habitId}`

type TrainingStore = 'lifts' | 'templates' | 'workouts'
type Store = StoreNames<StretchDB>
type WriteTx = IDBPTransaction<StretchDB, Store[], 'readwrite'>

const DB_NAME = 'bit-of-a-stretch'
const DB_VERSION = 4

const META_SETTINGS = 'settings'
const META_ROUTINE_ORDER = 'routineOrder'
const META_INITIALIZED = 'initialized'
const META_ACTIVE_WORKOUT = 'activeWorkout'
const META_TEMPLATE_ORDER = 'templateOrder'
const META_HABIT_ORDER = 'habitOrder'
const META_HABIT_SETTINGS = 'habitSettings'
const META_SYNC_CURSOR = 'sync:cursor'

// ── Sync bookkeeping ────────────────────────────────────────────────────────

/** Object stores whose records sync, each record addressed by its key. */
export const SYNCED_STORES = [
  'exercises',
  'routines',
  'lifts',
  'templates',
  'workouts',
  'habits',
  'habitLogs',
  'todos',
] as const
type SyncedStore = (typeof SYNCED_STORES)[number]

/** Meta records that sync, as collection `meta`. The running workout and flags stay local. */
export const SYNCED_META = [
  META_SETTINGS,
  META_ROUTINE_ORDER,
  META_TEMPLATE_ORDER,
  META_HABIT_ORDER,
  META_HABIT_SETTINGS,
] as const

export type Collection = SyncedStore | 'meta'

/** Field holding the key in stores with an inline key; habit logs have none. */
const KEY_FIELD: Partial<Record<SyncedStore, string>> = {
  exercises: 'id',
  routines: 'name',
  lifts: 'id',
  templates: 'id',
  workouts: 'id',
  habits: 'id',
  todos: 'id',
}

export interface OutboxEntry {
  c: Collection
  id: string
  /** When the record last changed here, ms; decides conflicts (newest wins). */
  t: number
}

/** A record as exchanged with the sync server; `data: null` means deleted. */
export interface SyncDoc extends OutboxEntry {
  data: unknown
}

const outboxKey = (c: Collection, id: string) => `${c}\u0001${id}`

type Mark = (c: Collection, id: string) => void

let shared: Promise<Storage> | undefined

/** The app's single connection, shared by all stores. */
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
  private readonly listeners = new Set<() => void>()
  private lastTime = 0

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
        if (oldVersion < 4) {
          db.createObjectStore('outbox')
        }
      },
    })
    return new Storage(db)
  }

  /** Called after every change that the sync should pick up. */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** Strictly increasing timestamps, so two quick edits keep their order. */
  private now(): number {
    this.lastTime = Math.max(Date.now(), this.lastTime + 1)
    return this.lastTime
  }

  /**
   * Runs a write and notes every record it marks in the outbox, in the same
   * transaction: a change is either saved and queued for sync, or neither.
   */
  private async tracked(
    stores: Store[],
    run: (tx: WriteTx, mark: Mark) => Promise<unknown>,
  ): Promise<void> {
    const tx = this.db.transaction([...new Set<Store>([...stores, 'outbox'])], 'readwrite')
    const t = this.now()
    const marks = new Map<string, OutboxEntry>()
    await run(tx, (c, id) => marks.set(outboxKey(c, id), { c, id, t }))
    const outbox = tx.objectStore('outbox')
    await Promise.all([...marks].map(([key, entry]) => outbox.put(entry, key)))
    await tx.done
    if (marks.size) for (const fn of this.listeners) fn()
  }

  // ── Stretching ────────────────────────────────────────────────────────────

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
    await this.tracked(['exercises', 'routines', 'meta'], async (tx, mark) => {
      const exerciseStore = tx.objectStore('exercises')
      const routineStore = tx.objectStore('routines')
      const meta = tx.objectStore('meta')
      const [oldExercises, oldRoutines] = await Promise.all([
        exerciseStore.getAllKeys(),
        routineStore.getAllKeys(),
      ])
      oldExercises.forEach((id) => mark('exercises', id))
      oldRoutines.forEach((name) => mark('routines', name))
      await Promise.all([exerciseStore.clear(), routineStore.clear()])
      exercises.forEach((e) => mark('exercises', e.id))
      routines.forEach((r) => mark('routines', r.name))
      mark('meta', META_SETTINGS)
      mark('meta', META_ROUTINE_ORDER)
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
    })
  }

  async putExercise(exercise: Exercise): Promise<void> {
    await this.tracked(['exercises'], async (tx, mark) => {
      mark('exercises', exercise.id)
      await tx.objectStore('exercises').put(exercise)
    })
  }

  async deleteExercise(id: string): Promise<void> {
    await this.tracked(['exercises'], async (tx, mark) => {
      mark('exercises', id)
      await tx.objectStore('exercises').delete(id)
    })
  }

  /** Saves a routine; pass `previousName` when it was renamed. */
  async putRoutine(routine: Routine, order: string[], previousName?: string): Promise<void> {
    await this.tracked(['routines', 'meta'], async (tx, mark) => {
      const store = tx.objectStore('routines')
      if (previousName !== undefined && previousName !== routine.name) {
        mark('routines', previousName)
        await store.delete(previousName)
      }
      mark('routines', routine.name)
      mark('meta', META_ROUTINE_ORDER)
      await Promise.all([store.put(routine), tx.objectStore('meta').put(order, META_ROUTINE_ORDER)])
    })
  }

  async deleteRoutine(name: string, order: string[]): Promise<void> {
    await this.tracked(['routines', 'meta'], async (tx, mark) => {
      mark('routines', name)
      mark('meta', META_ROUTINE_ORDER)
      await Promise.all([
        tx.objectStore('routines').delete(name),
        tx.objectStore('meta').put(order, META_ROUTINE_ORDER),
      ])
    })
  }

  async putSettings(settings: Settings): Promise<void> {
    await this.putMeta(META_SETTINGS, settings)
  }

  private async putMeta(key: (typeof SYNCED_META)[number], value: unknown): Promise<void> {
    await this.tracked(['meta'], async (tx, mark) => {
      mark('meta', key)
      await tx.objectStore('meta').put(value, key)
    })
  }

  /** One-off data upgrades record here that they ran. */
  async hasFlag(name: string): Promise<boolean> {
    return (await this.db.get('meta', `flag:${name}`)) === true
  }

  async setFlag(name: string): Promise<void> {
    await this.db.put('meta', true, `flag:${name}`)
  }

  // ── Training ──────────────────────────────────────────────────────────────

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
    await this.tracked([store], async (tx, mark) => {
      mark(store, value.id)
      await tx.objectStore(store).put(value)
    })
  }

  async delete(store: TrainingStore, id: string): Promise<void> {
    await this.tracked([store], async (tx, mark) => {
      mark(store, id)
      await tx.objectStore(store).delete(id)
    })
  }

  async putTemplateOrder(ids: string[]): Promise<void> {
    await this.putMeta(META_TEMPLATE_ORDER, ids)
  }

  /** Saves or clears the running workout; it stays on this device. */
  async putActiveWorkout(workout: Workout | undefined): Promise<void> {
    if (workout) await this.db.put('meta', workout, META_ACTIVE_WORKOUT)
    else await this.db.delete('meta', META_ACTIVE_WORKOUT)
  }

  /** Replaces all training data, e.g. from a backup. */
  async replaceTraining(data: TrainingData): Promise<void> {
    const stores = ['lifts', 'templates', 'workouts'] as const
    await this.tracked([...stores, 'meta'], async (tx, mark) => {
      const old = await Promise.all(stores.map((s) => tx.objectStore(s).getAllKeys()))
      stores.forEach((s, i) => old[i]!.forEach((id) => mark(s, id)))
      await Promise.all(stores.map((s) => tx.objectStore(s).clear()))
      data.lifts.forEach((l) => mark('lifts', l.id))
      data.templates.forEach((t) => mark('templates', t.id))
      data.workouts.forEach((w) => mark('workouts', w.id))
      mark('meta', META_TEMPLATE_ORDER)
      await Promise.all([
        ...data.lifts.map((l) => tx.objectStore('lifts').put(l)),
        ...data.templates.map((t) => tx.objectStore('templates').put(t)),
        ...data.workouts.map((w) => tx.objectStore('workouts').put(w)),
        tx.objectStore('meta').put(
          data.templates.map((t) => t.id),
          META_TEMPLATE_ORDER,
        ),
      ])
    })
  }

  // ── Habits ────────────────────────────────────────────────────────────────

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
    // Records can come from another device's older or newer app version via
    // sync: read them leniently, with defaults for missing fields.
    const data = parseHabitData({
      habits: habits.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)),
      logs: dayLogs,
      todos,
      settings,
    })!
    return { ...data, settingsStored: settings !== undefined }
  }

  async putHabit(habit: Habit, order: string[]): Promise<void> {
    await this.tracked(['habits', 'meta'], async (tx, mark) => {
      mark('habits', habit.id)
      mark('meta', META_HABIT_ORDER)
      await Promise.all([
        tx.objectStore('habits').put(habit),
        tx.objectStore('meta').put(order, META_HABIT_ORDER),
      ])
    })
  }

  /** Deletes a habit together with its logs. */
  async deleteHabit(id: string, order: string[], logDays: DateKey[]): Promise<void> {
    await this.tracked(['habits', 'habitLogs', 'meta'], async (tx, mark) => {
      mark('habits', id)
      mark('meta', META_HABIT_ORDER)
      logDays.forEach((day) => mark('habitLogs', logKey(day, id)))
      await Promise.all([
        tx.objectStore('habits').delete(id),
        ...logDays.map((day) => tx.objectStore('habitLogs').delete(logKey(day, id))),
        tx.objectStore('meta').put(order, META_HABIT_ORDER),
      ])
    })
  }

  async putHabitOrder(order: string[]): Promise<void> {
    await this.putMeta(META_HABIT_ORDER, order)
  }

  /** Saves a day's log of a habit; an empty or missing log removes it. */
  async putHabitLog(day: DateKey, habitId: string, log: HabitLog | undefined): Promise<void> {
    const key = logKey(day, habitId)
    await this.tracked(['habitLogs'], async (tx, mark) => {
      mark('habitLogs', key)
      const store = tx.objectStore('habitLogs')
      if (log?.done.length) await store.put({ ...log, day, habitId }, key)
      else await store.delete(key)
    })
  }

  async putTodo(todo: Todo): Promise<void> {
    await this.tracked(['todos'], async (tx, mark) => {
      mark('todos', todo.id)
      await tx.objectStore('todos').put(todo)
    })
  }

  async deleteTodo(id: string): Promise<void> {
    await this.tracked(['todos'], async (tx, mark) => {
      mark('todos', id)
      await tx.objectStore('todos').delete(id)
    })
  }

  async putHabitSettings(settings: HabitSettings): Promise<void> {
    await this.putMeta(META_HABIT_SETTINGS, settings)
  }

  /** Replaces all habit data, e.g. from a backup or a Takt export. */
  async replaceHabits(data: HabitData): Promise<void> {
    const stores = ['habits', 'habitLogs', 'todos'] as const
    await this.tracked([...stores, 'meta'], async (tx, mark) => {
      const old = await Promise.all(stores.map((s) => tx.objectStore(s).getAllKeys()))
      stores.forEach((s, i) => old[i]!.forEach((id) => mark(s, id)))
      await Promise.all(stores.map((s) => tx.objectStore(s).clear()))
      const logs = Object.entries(data.logs).flatMap(([day, entries]) =>
        Object.entries(entries).map(([habitId, log]) => ({ ...log, day, habitId })),
      )
      data.habits.forEach((h) => mark('habits', h.id))
      logs.forEach((l) => mark('habitLogs', logKey(l.day, l.habitId)))
      data.todos.forEach((t) => mark('todos', t.id))
      mark('meta', META_HABIT_ORDER)
      mark('meta', META_HABIT_SETTINGS)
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
    })
  }

  // ── Sync ──────────────────────────────────────────────────────────────────

  async syncCursor(): Promise<number> {
    const cursor = await this.db.get('meta', META_SYNC_CURSOR)
    return typeof cursor === 'number' ? cursor : 0
  }

  async pendingCount(): Promise<number> {
    return this.db.count('outbox')
  }

  /** Up to `limit` local changes with their current data (null when deleted). */
  async pendingChanges(limit: number): Promise<SyncDoc[]> {
    const stores = [...SYNCED_STORES, 'meta', 'outbox'] as const
    const tx = this.db.transaction(stores)
    const entries = await tx.objectStore('outbox').getAll(undefined, limit)
    return Promise.all(
      entries.map(async (entry) => {
        const data =
          entry.c === 'meta'
            ? await tx.objectStore('meta').get(entry.id)
            : await tx.objectStore(entry.c).get(entry.id)
        return { ...entry, data: data ?? null }
      }),
    )
  }

  /** Drops sent changes from the outbox, unless they changed again meanwhile. */
  async acknowledge(sent: OutboxEntry[]): Promise<void> {
    const tx = this.db.transaction('outbox', 'readwrite')
    await Promise.all(
      sent.map(async ({ c, id, t }) => {
        const key = outboxKey(c, id)
        const current = await tx.store.get(key)
        if (current?.t === t) await tx.store.delete(key)
      }),
    )
    await tx.done
  }

  /**
   * Writes changes from the server, unless this device changed the same record
   * later (that change is sent next). Returns the collections that changed.
   */
  async applyRemote(
    docs: SyncDoc[],
    cursor: number | undefined,
    /** Changes this device just sent; they come back from the server and are skipped. */
    sent: OutboxEntry[] = [],
  ): Promise<Set<Collection>> {
    const echoes = new Map(sent.map((e) => [outboxKey(e.c, e.id), e.t]))
    const changed = new Set<Collection>()
    const tx = this.db.transaction([...SYNCED_STORES, 'meta', 'outbox'], 'readwrite')
    const outbox = tx.objectStore('outbox')
    for (const doc of docs) {
      if (!isCollection(doc.c)) continue
      if (doc.c === 'meta' && !(SYNCED_META as readonly string[]).includes(doc.id)) continue
      const key = outboxKey(doc.c, doc.id)
      if (echoes.get(key) === doc.t) continue
      const local = await outbox.get(key)
      if (local && local.t > doc.t) continue
      if (local) await outbox.delete(key)
      await writeDoc(tx, doc)
      changed.add(doc.c)
    }
    if (cursor !== undefined) await tx.objectStore('meta').put(cursor, META_SYNC_CURSOR)
    await tx.done
    return changed
  }

  /**
   * Queues every synced record of this device, e.g. on first sign-in. With a
   * small `t` the server's versions win where both have the same record.
   */
  async queueAll(t: number): Promise<void> {
    const tx = this.db.transaction([...SYNCED_STORES, 'meta', 'outbox'], 'readwrite')
    const outbox = tx.objectStore('outbox')
    const keys = await Promise.all(SYNCED_STORES.map((s) => tx.objectStore(s).getAllKeys()))
    const meta = await tx.objectStore('meta').getAllKeys()
    const entries: OutboxEntry[] = [
      ...SYNCED_STORES.flatMap((c, i) => keys[i]!.map((id) => ({ c, id, t }))),
      ...meta
        .filter((id) => (SYNCED_META as readonly string[]).includes(id))
        .map((id) => ({ c: 'meta' as const, id, t })),
    ]
    for (const entry of entries) {
      const key = outboxKey(entry.c, entry.id)
      if (!(await outbox.get(key))) await outbox.put(entry, key)
    }
    await tx.done
  }

  /** Empties all synced data and the sync state, before taking over the server's data. */
  async clearSynced(): Promise<void> {
    const tx = this.db.transaction([...SYNCED_STORES, 'meta', 'outbox'], 'readwrite')
    await Promise.all([
      ...SYNCED_STORES.map((s) => tx.objectStore(s).clear()),
      ...SYNCED_META.map((key) => tx.objectStore('meta').delete(key)),
      tx.objectStore('outbox').clear(),
      tx.objectStore('meta').put(0, META_SYNC_CURSOR),
      // The data comes from the server, so no sample data on next start.
      tx.objectStore('meta').put(true, META_INITIALIZED),
    ])
    await tx.done
  }

  /** Forgets the sync position and pending changes, e.g. when signing out. */
  async resetSync(): Promise<void> {
    const tx = this.db.transaction(['meta', 'outbox'], 'readwrite')
    await Promise.all([
      tx.objectStore('outbox').clear(),
      tx.objectStore('meta').delete(META_SYNC_CURSOR),
    ])
    await tx.done
  }

  close() {
    this.db.close()
  }
}

const isCollection = (c: unknown): c is Collection =>
  c === 'meta' || (SYNCED_STORES as readonly unknown[]).includes(c)

type SyncTx = IDBPTransaction<StretchDB, (SyncedStore | 'meta' | 'outbox')[], 'readwrite'>

/** Puts or deletes one record from the server; skips records that do not fit. */
async function writeDoc(tx: SyncTx, doc: SyncDoc & { c: Collection }): Promise<void> {
  if (doc.c === 'meta') {
    const meta = tx.objectStore('meta')
    await (doc.data === null ? meta.delete(doc.id) : meta.put(doc.data, doc.id))
    return
  }
  const store = tx.objectStore(doc.c)
  if (doc.data === null) {
    await store.delete(doc.id)
    return
  }
  if (typeof doc.data !== 'object' || Array.isArray(doc.data)) return
  const field = KEY_FIELD[doc.c]
  if (field) {
    // The record must carry the key it is filed under.
    if ((doc.data as Record<string, unknown>)[field] !== doc.id) return
    await store.put(doc.data as never)
  } else {
    await store.put(doc.data as never, doc.id)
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
