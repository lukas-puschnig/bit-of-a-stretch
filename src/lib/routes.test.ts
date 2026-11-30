import { describe, expect, it } from 'vitest'
import { href, parseHash, type Route } from './routes'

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
})
