import { describe, expect, it } from 'vitest'
import type { Template, Workout, WorkoutSet } from './types'
import {
  combineTemplate,
  completeSet,
  finishWorkout,
  formatSet,
  nextSet,
  parseField,
  partOf,
  previousSets,
  setDefaults,
  templateFromWorkout,
  valuesOf,
  workoutFromTemplate,
  workoutParts,
  workoutStats,
} from './workout'

const set = (over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: Math.random().toString(36),
  kind: 'normal',
  done: true,
  ...over,
})

const workout = (startedAt: number, sets: WorkoutSet[], liftId = 'bench'): Workout => ({
  id: `w${startedAt}`,
  name: 'W',
  startedAt,
  endedAt: startedAt + 3_600_000,
  exercises: [{ id: `e${startedAt}`, liftId, sets }],
})

describe('previousSets', () => {
  const history = [
    workout(1000, [set({ weight: 60, reps: 8 })]),
    workout(3000, [set({ weight: 65, reps: 6 }), set({ weight: 65, reps: 5 })]),
    workout(5000, [set({ reps: 10 })], 'pull-up'),
  ]

  it('takes the most recent workout with that exercise', () => {
    expect(previousSets(history, 'bench').map((s) => s.weight)).toEqual([65, 65])
  })

  it('ignores workouts at or after the given start, e.g. the running one', () => {
    expect(previousSets(history, 'bench', 3000).map((s) => s.weight)).toEqual([60])
    expect(previousSets(history, 'squat')).toEqual([])
  })
})

describe('completeSet', () => {
  it('fills only the empty fields from the defaults and stamps the time', () => {
    const done = completeSet(
      set({ done: false, reps: 7 }),
      'weightReps',
      { weight: 62.5, reps: 8 },
      42,
    )
    expect(done).toMatchObject({ weight: 62.5, reps: 7, done: true, doneAt: 42 })
  })
})

describe('setDefaults', () => {
  const fields = ['weight', 'reps'] as const

  it('takes the same set of the last session, field by field', () => {
    const previous = [set({ weight: 60, reps: 8 }), set({ weight: 65, reps: 6 })]
    const defaults = setDefaults([set(), set({ weight: 70 })], previous, fields)
    expect(defaults).toEqual([
      { weight: 60, reps: 8 },
      { weight: 65, reps: 6 },
    ])
  })

  it('falls back to the set above', () => {
    const sets = [set({ weight: 40, reps: 10 }), set({ reps: 9 }), set()]
    expect(setDefaults(sets, [], fields)).toEqual([
      {},
      { weight: 40, reps: 10 },
      { weight: 40, reps: 9 },
    ])
  })
})

describe('nextSet', () => {
  it('starts empty, as a working set after a warm-up', () => {
    const next = nextSet({ id: 'e', liftId: 'x', sets: [set({ kind: 'warmup', weight: 20 })] })
    expect(next).toMatchObject({ kind: 'normal', done: false })
    expect(next.weight).toBeUndefined()
  })
})

describe('workout lifecycle', () => {
  it('keeps only checked sets and drops empty exercises on finish', () => {
    const running: Workout = {
      ...workout(0, [set({ weight: 50, reps: 5 }), set({ done: false })]),
      lapStartedAt: 10,
    }
    running.exercises.push({ id: 'x', liftId: 'curl', sets: [set({ done: false })] })
    const done = finishWorkout(running, 1_800_000)
    expect(done.exercises).toHaveLength(1)
    expect(done.exercises[0]!.sets).toHaveLength(1)
    expect(done).not.toHaveProperty('lapStartedAt')
    expect(workoutStats(done)).toEqual({ duration: 1800, sets: 1, volume: 250 })
  })

  it('does not count warm-ups as volume', () => {
    const w = workout(0, [
      set({ kind: 'warmup', weight: 40, reps: 10 }),
      set({ weight: 80, reps: 5 }),
    ])
    expect(workoutStats(w).volume).toBe(400)
  })

  it('round-trips through a template without values', () => {
    const template = templateFromWorkout(
      workout(0, [set({ kind: 'warmup', weight: 40, reps: 10 }), set({ weight: 70, reps: 5 })]),
      't1',
    )
    expect(template.exercises[0]!.sets.map((s) => valuesOf(s))).toEqual([{}, {}])
    const next = workoutFromTemplate(template, 99)
    expect(next.templateId).toBe('t1')
    expect(next.startedAt).toBe(99)
    expect(next.exercises[0]!.sets).toMatchObject([
      { kind: 'warmup', done: false },
      { kind: 'normal', done: false },
    ])
    expect(next.exercises[0]!.sets[1]!.weight).toBeUndefined()
  })
})

describe('combined workouts', () => {
  const legs: Template = {
    id: 'legs',
    name: 'Legs',
    exercises: [{ id: 'a', liftId: 'squat', rest: 120, sets: [set(), set()] }],
  }
  const core: Template = {
    id: 'core',
    name: 'Core',
    exercises: [{ id: 'b', liftId: 'crunch', sets: [set()] }],
  }

  it('marks the added exercises as part of their template', () => {
    const combined = combineTemplate(workoutFromTemplate(legs, 0), core)
    expect(combined.exercises.map((e) => e.liftId)).toEqual(['squat', 'crunch'])
    expect(workoutParts(combined)).toEqual(['legs', 'core'])
    expect(combined.exercises[0]!.rest).toBe(120)
  })

  it('plans each template only from its own exercises', () => {
    const combined = combineTemplate(workoutFromTemplate(legs, 0), core)
    combined.exercises.push({ id: 'c', liftId: 'calf-raise', sets: [set()] })
    const planned = templateFromWorkout(combined, 'core', 'core')
    expect(planned.exercises.map((e) => e.liftId)).toEqual(['crunch'])
    expect(planned.exercises[0]).not.toHaveProperty('templateId')
    // An exercise added by hand belongs to the template the workout started from.
    const legsPlan = templateFromWorkout(combined, 'legs', 'legs')
    expect(legsPlan.exercises.map((e) => e.liftId)).toEqual(['squat', 'calf-raise'])
  })

  it('starting from nothing, the first added template takes the loose exercises', () => {
    const w = combineTemplate(
      { id: 'w', name: 'W', startedAt: 0, exercises: [{ id: 'x', liftId: 'row', sets: [] }] },
      core,
    )
    expect(workoutParts(w)).toEqual(['core'])
    expect(partOf(w, w.exercises[0]!)).toBe('core')
  })
})

describe('fields', () => {
  it('parses decimal commas and clock durations', () => {
    expect(parseField('weight', '62,5')).toBe(62.5)
    expect(parseField('reps', '8')).toBe(8)
    expect(parseField('duration', '1:30')).toBe(90)
    expect(parseField('duration', '45')).toBe(45)
    expect(parseField('weight', '')).toBeUndefined()
    expect(parseField('weight', 'abc')).toBeUndefined()
  })

  it('formats sets per tracking type', () => {
    expect(formatSet({ weight: 60, reps: 8 }, 'weightReps')).toBe('60 kg × 8')
    expect(formatSet({ reps: 12 }, 'reps')).toBe('12')
    expect(formatSet({ weight: 60, reps: 8, rpe: 8.5 }, 'weightReps')).toBe('60 kg × 8 @ 8.5')
    expect(formatSet({ duration: 75 }, 'duration')).toBe('1:15')
    expect(formatSet({ distance: 5, duration: 1500 }, 'distanceDuration')).toBe('5 km · 25:00')
  })
})
