import { describe, expect, it } from 'vitest'
import {
  bestsBefore,
  change,
  compareWorkout,
  e1rm,
  exerciseVolume,
  liftSessions,
  setRecords,
  partSeries,
  similarWorkouts,
} from './stats'
import type { Workout, WorkoutSet } from './types'

let n = 0
const set = (weight: number | undefined, reps: number, extra: Partial<WorkoutSet> = {}) =>
  ({
    id: `s${n++}`,
    kind: 'normal',
    done: true,
    reps,
    ...(weight !== undefined && { weight }),
    ...extra,
  }) as WorkoutSet

const workout = (id: string, day: number, sets: WorkoutSet[], name = 'Pull'): Workout => ({
  id,
  name,
  startedAt: new Date(2026, 10, day, 19).getTime(),
  endedAt: new Date(2026, 10, day, 20).getTime(),
  exercises: [{ id: `${id}-e`, liftId: 'lat', sets }],
})

const history = [
  workout('w3', 25, [set(35, 15), set(35, 10)]),
  workout('w2', 11, [set(40, 15), set(45, 10), set(40, 6)]),
  workout('w1', 6, [set(40, 12), set(45, 8), set(10, 20, { kind: 'warmup' })]),
]

describe('stats', () => {
  it('counts the body weight per rep for body-weight exercises', () => {
    const pullUps = { liftId: 'pull-up', sets: [set(undefined, 10), set(undefined, 8)] }
    expect(exerciseVolume(pullUps)).toBe(0)
    expect(exerciseVolume(pullUps, (id) => (id === 'pull-up' ? 80 : 0))).toBe(1440)
    const result = compareWorkout(history[0]!, history, () => 10)
    expect(result.volume).toBe(45 * 15 + 45 * 10)
  })

  it('estimates the one-rep max like Hevy', () => {
    expect(e1rm(100, 1)).toBe(100)
    expect(e1rm(60, 10)).toBeCloseTo(80)
  })

  it('collects bests before a date, ignoring warm-ups', () => {
    const before = bestsBefore(history, 'lat', 'weightReps', history[1]!.startedAt)
    expect(before).toEqual({ weight: 45, e1rm: 57, setVolume: 480 })
  })

  it('marks sets that beat everything before, including earlier sets', () => {
    const prior = { weight: 45, e1rm: 57, setVolume: 480 }
    expect(setRecords([set(40, 15), set(50, 8), set(50, 9)], 'weightReps', prior)).toEqual([
      ['e1rm', 'setVolume'],
      ['weight', 'e1rm'],
      ['e1rm'],
    ])
    // Nothing to beat the first time, not even the set before.
    expect(setRecords([set(40, 10), set(50, 10)], 'weightReps', {})).toEqual([[], []])
  })

  it('lists sessions oldest first', () => {
    const sessions = liftSessions(history, 'lat', 'weightReps')
    expect(sessions.map((s) => [s.workoutId, s.volume, s.reps])).toEqual([
      ['w1', 840, 20],
      ['w2', 1290, 31],
      ['w3', 875, 25],
    ])
  })

  it('compares a workout with earlier runs of the same name', () => {
    const result = compareWorkout(history[0]!, history)
    expect(result).toMatchObject({
      volume: 875,
      previous: { volume: 1290 },
      average: 1065,
      rank: 2,
      runs: 3,
    })
    expect(result.series.map((s) => [s.id, s.current])).toEqual([
      ['w1', false],
      ['w2', false],
      ['w3', true],
    ])
    expect(change(875, 1290)).toBeCloseTo(-0.3217, 3)
  })

  it('splits a combined workout into its templates, each its own series', () => {
    const legs = (id: string, day: number): Workout => ({
      ...workout(id, day, [set(100, 5)]),
      name: 'Legs',
      templateId: 'legs',
    })
    const combo: Workout = {
      ...legs('c', 20),
      name: 'Legs + Core',
      exercises: [
        { id: 'c1', liftId: 'squat', sets: [set(110, 5)] },
        { id: 'c2', liftId: 'crunch', templateId: 'core', sets: [set(20, 10)] },
      ],
    }
    const all = [legs('l1', 6), combo, ...history]
    const series = partSeries(all, 0, (id) => ({ legs: 'Legs', core: 'Core' })[id])
    expect(series.map((s) => [s.key, s.name, s.points.map((p) => p.volume)])).toEqual([
      ['name:pull', 'Pull', [840, 1290, 875]],
      ['legs', 'Legs', [500, 550]],
      ['core', 'Core', [200]],
    ])
    // Legs + core compares with legs + core only, not with legs alone.
    expect(similarWorkouts(all, combo)).toEqual([])
    expect(similarWorkouts(all, all[0]!)).toEqual([])
  })
})
