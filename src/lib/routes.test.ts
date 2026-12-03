import { describe, expect, it } from 'vitest'
import { backTarget, href, parseHash, type Route } from './routes'

describe('routes', () => {
  const routes: Route[] = [
    { name: 'home' },
    { name: 'play', routine: 'Hüfte & Beine' },
    { name: 'edit-routine' },
    { name: 'edit-routine', routine: 'A/B' },
    { name: 'exercises' },
    { name: 'data' },
    { name: 'training' },
    { name: 'workout' },
    { name: 'workout-detail', id: 'abc123' },
    { name: 'edit-template' },
    { name: 'edit-template', id: 'x/y' },
    { name: 'lifts' },
    { name: 'lift-stats', id: 'hevy-face-pull' },
  ]

  it.each(routes)('round-trips %o', (route) => {
    expect(parseHash(href(route))).toEqual(route)
  })

  it('falls back to home for unknown hashes', () => {
    expect(parseHash('#/nope')).toEqual({ name: 'home' })
    expect(parseHash('')).toEqual({ name: 'home' })
  })

  describe('back', () => {
    it('stays on the section overviews, so back leaves the app there', () => {
      expect(backTarget({ name: 'habits' })).toBeUndefined()
      expect(backTarget({ name: 'home' })).toBeUndefined()
      expect(backTarget({ name: 'training' })).toBeUndefined()
    })

    it('goes up to the overview of the section', () => {
      expect(backTarget({ name: 'play', routine: 'x' })).toEqual({ name: 'home' })
      expect(backTarget({ name: 'exercises' })).toEqual({ name: 'home' })
      expect(backTarget({ name: 'workout' })).toEqual({ name: 'training' })
      expect(backTarget({ name: 'edit-template', id: 'a' })).toEqual({ name: 'training' })
      expect(backTarget({ name: 'workout-detail', id: 'a' })).toEqual({ name: 'training' })
    })

    it('returns to where exercise stats and data were opened from', () => {
      const workout: Route = { name: 'workout' }
      expect(backTarget({ name: 'lift-stats', id: 'a' }, workout)).toEqual(workout)
      expect(backTarget({ name: 'lift-stats', id: 'a' })).toEqual({ name: 'lifts' })
      expect(backTarget({ name: 'data' }, { name: 'home' })).toEqual({ name: 'home' })
      expect(backTarget({ name: 'data' }, { name: 'lifts' })).toEqual({ name: 'habits' })
    })
  })
})
