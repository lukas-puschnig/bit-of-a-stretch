import { describe, expect, it } from 'vitest'
import { buildPlan, exerciseTotalDuration, migrateRestAfter } from './plan'
import type { Exercise, Routine } from './types'

const pancake: Exercise = { id: 'pancake', name: 'Pancake', duration: 60, bilateral: false }
const pigeon: Exercise = { id: 'pigeon', name: 'Pigeon', duration: 45, bilateral: true }
const lunge: Exercise = {
  id: 'lunge',
  name: 'Lunge',
  duration: 30,
  bilateral: true,
  switchTime: 8,
}
const library = new Map([pancake, pigeon, lunge].map((e) => [e.id, e]))

function routine(overrides: Partial<Routine> = {}): Routine {
  return {
    name: 'Test',
    prepTime: 10,
    restTime: 15,
    entries: [{ exerciseId: 'pancake' }, { exerciseId: 'pigeon' }],
    ...overrides,
  }
}

describe('buildPlan', () => {
  it('expands bilateral exercises into left, switch and right', () => {
    const plan = buildPlan(routine(), library, 5)
    expect(plan.phases.map((p) => [p.kind, p.duration, p.entryIndex, p.side])).toEqual([
      ['prep', 10, 0, undefined],
      ['work', 60, 0, undefined],
      ['rest', 15, 1, undefined],
      ['work', 45, 1, 'left'],
      ['switch', 5, 1, 'right'],
      ['work', 45, 1, 'right'],
    ])
  })

  it('skips disabled entries together with the rest before them', () => {
    const plan = buildPlan(
      routine({
        entries: [
          { exerciseId: 'pigeon', disabled: true },
          { exerciseId: 'pancake', restBefore: 30 },
          { exerciseId: 'lunge', restBefore: 40, disabled: true },
          { exerciseId: 'pancake', restBefore: 20 },
        ],
      }),
      library,
      5,
    )
    expect(plan.entries.map((e) => e.exercise.id)).toEqual(['pancake', 'pancake'])
    // The first playable entry follows the prep directly.
    expect(plan.phases.map((p) => [p.kind, p.duration, p.entryIndex])).toEqual([
      ['prep', 10, 0],
      ['work', 60, 0],
      ['rest', 20, 1],
      ['work', 60, 1],
    ])
  })

  it('computes start offsets and total duration', () => {
    const plan = buildPlan(routine(), library, 5)
    expect(plan.phases.map((p) => p.start)).toEqual([0, 10, 70, 85, 130, 135])
    expect(plan.totalDuration).toBe(180)
  })

  it('applies entry overrides before exercise and routine defaults', () => {
    const plan = buildPlan(
      routine({
        entries: [
          { exerciseId: 'lunge', duration: 20, switchTime: 3 },
          { exerciseId: 'pancake', restBefore: 0 },
        ],
      }),
      library,
      5,
    )
    expect(plan.entries[0]).toMatchObject({ duration: 20, switchTime: 3 })
    expect(plan.entries[1]).toMatchObject({ restBefore: 0 })
    expect(plan.entries[0]?.totalDuration).toBe(43)
    expect(plan.phases.some((p) => p.kind === 'rest')).toBe(false)
  })

  it('keeps the rest with the entry after it when entries are reordered', () => {
    const entries = [{ exerciseId: 'pancake' }, { exerciseId: 'pigeon', restBefore: 30 }]
    const swapped = buildPlan(routine({ entries: [entries[1]!, entries[0]!] }), library, 5)
    // Pigeon is first now, so its rest is replaced by the prep; pancake gets the default.
    expect(swapped.phases.filter((p) => p.kind === 'rest').map((p) => p.duration)).toEqual([15])
    const back = buildPlan(routine({ entries }), library, 5)
    expect(back.phases.find((p) => p.kind === 'rest')).toMatchObject({
      duration: 30,
      entryIndex: 1,
    })
  })

  it('splits repetitions into holds with short releases', () => {
    const tuck: Exercise = { id: 'tuck', name: 'Tuck', duration: 5, bilateral: false, reps: 3 }
    const plan = buildPlan(
      routine({ prepTime: 0, entries: [{ exerciseId: 'tuck' }] }),
      new Map([[tuck.id, tuck]]),
      5,
    )
    expect(plan.phases.map((p) => [p.kind, p.duration, p.rep])).toEqual([
      ['work', 5, 1],
      ['relax', 3, 2],
      ['work', 5, 2],
      ['relax', 3, 3],
      ['work', 5, 3],
    ])
    expect(plan.entries[0]?.totalDuration).toBe(21)
  })

  it('repeats on both sides and lets the entry override the count', () => {
    const press: Exercise = {
      id: 'press',
      name: 'Press',
      duration: 5,
      bilateral: true,
      reps: 3,
      repRest: 2,
    }
    const plan = buildPlan(
      routine({ prepTime: 0, entries: [{ exerciseId: 'press', reps: 2 }] }),
      new Map([[press.id, press]]),
      4,
    )
    expect(plan.phases.map((p) => [p.kind, p.side, p.rep])).toEqual([
      ['work', 'left', 1],
      ['relax', 'left', 2],
      ['work', 'left', 2],
      ['switch', 'right', undefined],
      ['work', 'right', 1],
      ['relax', 'right', 2],
      ['work', 'right', 2],
    ])
    expect(plan.totalDuration).toBe(2 * (2 * 5 + 2) + 4)
  })

  it('prefers the exercise switch time over the global default', () => {
    const plan = buildPlan(routine({ entries: [{ exerciseId: 'lunge' }] }), library, 5)
    expect(plan.entries[0]?.switchTime).toBe(8)
  })

  it('skips zero-length phases', () => {
    const plan = buildPlan(routine({ prepTime: 0, restTime: 0 }), library, 0)
    expect(plan.phases.map((p) => p.kind)).toEqual(['work', 'work', 'work'])
  })

  it('drops entries whose exercise is missing and reports them', () => {
    const plan = buildPlan(
      routine({ entries: [{ exerciseId: 'ghost' }, { exerciseId: 'pancake' }] }),
      library,
      5,
    )
    expect(plan.missingExerciseIds).toEqual(['ghost'])
    expect(plan.entries).toHaveLength(1)
    expect(plan.entries[0]?.index).toBe(0)
  })

  it('returns an empty plan for an empty routine', () => {
    const plan = buildPlan(routine({ entries: [] }), library, 5)
    expect(plan.phases).toEqual([])
    expect(plan.totalDuration).toBe(0)
  })
})

describe('exerciseTotalDuration', () => {
  it('counts both sides plus the switch for bilateral exercises', () => {
    expect(exerciseTotalDuration(pigeon, 5)).toBe(95)
    expect(exerciseTotalDuration(lunge, 5)).toBe(68)
    expect(exerciseTotalDuration(pancake, 5)).toBe(60)
  })

  it('counts repetitions with the releases between them', () => {
    expect(exerciseTotalDuration({ ...pancake, duration: 5, reps: 5 }, 5)).toBe(37)
  })
})

describe('migrateRestAfter', () => {
  it('moves each rest to the entry that follows it', () => {
    const legacy = routine({
      entries: [
        { exerciseId: 'pancake', restAfter: 20 },
        { exerciseId: 'pigeon', restAfter: 5 },
        { exerciseId: 'lunge' },
      ] as Routine['entries'],
    })
    expect(migrateRestAfter(legacy).entries).toEqual([
      { exerciseId: 'pancake' },
      { exerciseId: 'pigeon', restBefore: 20 },
      { exerciseId: 'lunge', restBefore: 5 },
    ])
  })
})
