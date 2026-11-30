import { describe, expect, it } from 'vitest'
import {
  bestsBefore,
  change,
  compareWorkout,
  e1rm,
  liftSessions,
  setRecords,
  weeklyVolume,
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

  it('sums volume per week', () => {
    const weeks = weeklyVolume(history, 4, new Date(2026, 10, 26).getTime())
    expect(weeks.map((w) => [new Date(w.start).getDate(), w.volume, w.workouts])).toEqual([
      [2, 840, 1],
      [9, 1290, 1],
      [16, 0, 0],
      [23, 875, 1],
    ])
  })
})
