import { describe, expect, it } from 'vitest'
import { FIELDS } from './types'
import { catalogLifts, starterTemplates } from './catalog'

describe('starter templates', () => {
  const lifts = new Map(catalogLifts('de').map((l) => [l.id, l]))

  it('only use exercises from the catalog', () => {
    for (const template of starterTemplates()) {
      for (const exercise of template.exercises) {
        expect(lifts.has(exercise.liftId), `${template.name}: ${exercise.liftId}`).toBe(true)
      }
    }
  })

  it('only plan values the exercise tracks', () => {
    for (const template of starterTemplates()) {
      for (const exercise of template.exercises) {
        const fields: readonly string[] = FIELDS[lifts.get(exercise.liftId)!.tracking]
        for (const set of exercise.sets) {
          for (const key of ['weight', 'reps', 'duration', 'distance'] as const) {
            if (set[key] !== undefined) expect(fields, exercise.liftId).toContain(key)
          }
        }
      }
    }
  })

  it('have unique catalog ids', () => {
    const ids = catalogLifts('en').map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('catalog lifts', () => {
  it('count body weight only where the body is the load', () => {
    const shares = Object.fromEntries(
      catalogLifts('de')
        .filter((l) => l.bodyWeightShare)
        .map((l) => [l.id, l.bodyWeightShare]),
    )
    expect(shares).toEqual({ 'pull-up': 1, 'chin-up': 1, dip: 1, 'push-up': 0.65 })
  })
})
