import { describe, expect, it } from 'vitest'
import { createBackup, mergeBy, parseBackup } from './backup'
import { DEFAULT_SETTINGS } from './types'
import { ValidationError } from './validation'

const exercise = { id: 'a', name: 'A', duration: 30, bilateral: false }
const routine = { name: 'R', prepTime: 5, restTime: 10, entries: [{ exerciseId: 'a' }] }

describe('backup round trip', () => {
  it('parses what it exports', () => {
    const backup = createBackup([exercise], [routine], DEFAULT_SETTINGS, new Date(0))
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup)
  })

  it('carries workout tracking data', () => {
    const training = {
      lifts: [
        {
          id: 'l',
          name: 'Lift',
          muscle: 'chest' as const,
          tracking: 'reps' as const,
          custom: true,
        },
      ],
      templates: [],
      workouts: [
        {
          id: 'w',
          name: 'W',
          startedAt: 1,
          endedAt: 2,
          exercises: [
            {
              id: 'e',
              liftId: 'l',
              sets: [{ id: 's', kind: 'normal' as const, reps: 5, done: true }],
            },
          ],
        },
      ],
    }
    const backup = createBackup([], [], DEFAULT_SETTINGS, new Date(0), training)
    expect(parseBackup(JSON.stringify(backup)).training).toEqual(training)
  })

  it('reads version 1 backups without training data', () => {
    const backup = { ...createBackup([exercise], [], DEFAULT_SETTINGS), version: 1 }
    expect(parseBackup(JSON.stringify(backup)).training).toBeUndefined()
  })

  it('rejects non-JSON and foreign files', () => {
    expect(() => parseBackup('{')).toThrow(ValidationError)
    expect(() => parseBackup('{"exercises": []}')).toThrow('validation.notBackup')
  })

  it('rejects backups from newer versions', () => {
    const backup = { ...createBackup([], [], DEFAULT_SETTINGS), version: 99 }
    expect(() => parseBackup(JSON.stringify(backup))).toThrow('validation.newerVersion')
  })

  it('reports the path of invalid fields', () => {
    const backup = createBackup([{ ...exercise, duration: -1 }], [], DEFAULT_SETTINGS)
    expect(() => parseBackup(JSON.stringify(backup))).toThrow('exercises[0].duration')
  })

  it('rejects duplicate ids', () => {
    const backup = createBackup([exercise, exercise], [], DEFAULT_SETTINGS)
    expect(() => parseBackup(JSON.stringify(backup))).toThrow('validation.duplicateExercise')
  })

  it('ignores unknown theme values', () => {
    const backup = createBackup([], [], { ...DEFAULT_SETTINGS, theme: 'neon' as 'dark' })
    expect(parseBackup(JSON.stringify(backup)).settings.theme).toBe('system')
  })

  it('falls back to default settings', () => {
    const backup = { ...createBackup([], [], DEFAULT_SETTINGS), settings: undefined }
    expect(parseBackup(JSON.stringify(backup)).settings).toEqual(DEFAULT_SETTINGS)
  })
})

describe('mergeBy', () => {
  it('replaces matching items in place and appends new ones', () => {
    const merged = mergeBy(
      [
        { k: 'a', v: 1 },
        { k: 'b', v: 1 },
      ],
      [
        { k: 'b', v: 2 },
        { k: 'c', v: 2 },
      ],
      (x) => x.k,
    )
    expect(merged).toEqual([
      { k: 'a', v: 1 },
      { k: 'b', v: 2 },
      { k: 'c', v: 2 },
    ])
  })
})
