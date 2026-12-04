import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Exercise, type Routine } from '../model/types'
import { Storage } from './db'

const exercise: Exercise = { id: 'a', name: 'A', duration: 30, bilateral: false }
const routine = (name: string): Routine => ({
  name,
  prepTime: 5,
  restTime: 10,
  entries: [{ exerciseId: 'a' }],
})

let storage: Storage
let dbCount = 0
const open = async () => (storage = await Storage.open(`test-${dbCount++}`))

afterEach(() => storage.close())

describe('Storage', () => {
  it('starts empty and uninitialized', async () => {
    await open()
    expect(await storage.load()).toEqual({
      exercises: [],
      routines: [],
      settings: undefined,
      initialized: false,
    })
  })

  it('replaces all data and keeps routine order', async () => {
    await open()
    await storage.replaceAll([exercise], [routine('Z'), routine('A')], DEFAULT_SETTINGS)
    const data = await storage.load()
    expect(data.initialized).toBe(true)
    expect(data.exercises).toEqual([exercise])
    expect(data.routines.map((r) => r.name)).toEqual(['Z', 'A'])
    expect(data.settings).toEqual(DEFAULT_SETTINGS)
  })

  it('renames a routine by deleting the old key', async () => {
    await open()
    await storage.replaceAll([exercise], [routine('Old')], DEFAULT_SETTINGS)
    await storage.putRoutine(routine('New'), ['New'], 'Old')
    expect((await storage.load()).routines.map((r) => r.name)).toEqual(['New'])
  })

  it('stores training data and the running workout', async () => {
    await open()
    const workout = (id: string, startedAt: number) => ({
      id,
      name: id,
      startedAt,
      exercises: [],
    })
    await storage.put('workouts', workout('old', 1))
    await storage.put('workouts', workout('new', 2))
    await storage.putActiveWorkout(workout('running', 3))
    let data = await storage.loadTraining()
    expect(data.workouts.map((w) => w.id)).toEqual(['new', 'old'])
    expect(data.active?.id).toBe('running')
    await storage.putActiveWorkout(undefined)
    await storage.delete('workouts', 'old')
    data = await storage.loadTraining()
    expect(data.active).toBeUndefined()
    expect(data.workouts.map((w) => w.id)).toEqual(['new'])
  })

  it('deletes routines and exercises', async () => {
    await open()
    await storage.replaceAll([exercise], [routine('R')], DEFAULT_SETTINGS)
    await storage.deleteRoutine('R', [])
    await storage.deleteExercise('a')
    const data = await storage.load()
    expect(data.routines).toEqual([])
    expect(data.exercises).toEqual([])
  })
})

describe('Storage sync bookkeeping', () => {
  const todo = (id: string, title = id) => ({ id, title, createdOn: '2026-11-01' })

  it('queues every change in the outbox with its current data', async () => {
    await open()
    await storage.putTodo(todo('t1'))
    await storage.putHabitLog('2026-11-29', 'h1', { done: ['x'], complete: true })
    await storage.putRoutine(routine('New'), ['New'], 'Old')
    const pending = await storage.pendingChanges(100)
    const byKey = Object.fromEntries(pending.map((p) => [`${p.c}/${p.id}`, p.data]))
    expect(byKey['todos/t1']).toEqual(todo('t1'))
    expect(byKey['habitLogs/2026-11-29|h1']).toMatchObject({ done: ['x'], complete: true })
    // A rename sends the new routine and deletes the old one.
    expect(byKey['routines/New']).toMatchObject({ name: 'New' })
    expect(byKey['routines/Old']).toBeNull()
    expect(byKey['meta/routineOrder']).toEqual(['New'])
  })

  it('does not queue local-only records', async () => {
    await open()
    await storage.setFlag('x')
    await storage.putActiveWorkout({ id: 'w', name: '', startedAt: 1, exercises: [] })
    expect(await storage.pendingCount()).toBe(0)
  })

  it('keeps a change that happened again while it was being sent', async () => {
    await open()
    await storage.putTodo(todo('t1'))
    const sent = await storage.pendingChanges(100)
    await storage.putTodo(todo('t1', 'changed'))
    await storage.acknowledge(sent)
    const [left] = await storage.pendingChanges(100)
    expect(left?.data).toMatchObject({ title: 'changed' })
    await storage.acknowledge(await storage.pendingChanges(100))
    expect(await storage.pendingCount()).toBe(0)
  })

  it('applies newer remote changes and keeps newer local ones', async () => {
    await open()
    await storage.putTodo(todo('local', 'mine'))
    const t = (await storage.pendingChanges(1))[0]!.t
    const changed = await storage.applyRemote(
      [
        { c: 'todos', id: 'local', t: t - 1, data: todo('local', 'theirs') },
        { c: 'todos', id: 'remote', t: 5, data: todo('remote') },
        { c: 'habits', id: 'gone', t: 5, data: null },
        { c: 'meta', id: 'activeWorkout', t: 5, data: { id: 'x' } },
        { c: 'todos', id: 'wrong-key', t: 5, data: todo('other') },
      ],
      42,
    )
    const habits = await storage.loadHabits()
    expect(habits.todos.map((x) => x.title).sort()).toEqual(['mine', 'remote'])
    expect(changed).toEqual(new Set(['todos', 'habits']))
    expect(await storage.syncCursor()).toBe(42)
    expect(await storage.pendingCount()).toBe(1)

    // A newer remote change wins and clears the local one.
    await storage.applyRemote([{ c: 'todos', id: 'local', t: t + 1, data: null }], 43)
    expect((await storage.loadHabits()).todos.map((x) => x.id)).toEqual(['remote'])
    expect(await storage.pendingCount()).toBe(0)
  })

  it('fills in habit settings that an older app version synced without newer fields', async () => {
    await open()
    await storage.applyRemote(
      [{ c: 'meta', id: 'habitSettings', t: 5, data: { dayStartHour: 3, gymBag: true } }],
      1,
    )
    const { settings } = await storage.loadHabits()
    expect(settings.dayStartHour).toBe(3)
    expect(settings.gymDays).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('queues everything for a first sync and clears it to take over the server', async () => {
    await open()
    await storage.replaceAll([exercise], [routine('A')], DEFAULT_SETTINGS)
    await storage.acknowledge(await storage.pendingChanges(100))
    await storage.queueAll(1)
    const keys = (await storage.pendingChanges(100)).map((p) => `${p.c}/${p.id}`).sort()
    expect(keys).toEqual(['exercises/a', 'meta/routineOrder', 'meta/settings', 'routines/A'])
    await storage.clearSynced()
    const data = await storage.load()
    expect(data).toMatchObject({ exercises: [], routines: [], initialized: true })
    expect(await storage.pendingCount()).toBe(0)
  })
})
