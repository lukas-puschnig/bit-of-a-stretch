import { describe, expect, it } from 'vitest'
import {
  bagList,
  GYM_BAG_ID,
  readBag,
  setActivities,
  setOff,
  suggestActivities,
  toggleActivity,
  togglePacked,
  type Activity,
} from './gymbag'

const needed = (...activities: Activity[]) =>
  bagList({ activities: new Set(activities), packed: new Set(), off: false })
    .items.filter((i) => i.isNeeded)
    .map((i) => i.id)

describe('gym bag', () => {
  it('always packs towel and shake, aqua shoes and any outfit by default', () => {
    expect(needed()).toEqual(['towel', 'shake', 'aquaShoes', 'outfit'])
    expect(needed('core')).toEqual(['towel', 'shake', 'aquaShoes', 'outfit'])
  })

  it('adds gloves for push and pull only', () => {
    expect(needed('push')).toContain('gloves')
    expect(needed('pull')).toContain('gloves')
    expect(needed('legs')).not.toContain('gloves')
  })

  it('swaps aqua shoes for normal ones for spinning, with bike things and a bottle', () => {
    expect(needed('spinning')).toEqual(['towel', 'shake', 'shoes', 'outfit', 'bike', 'bottle'])
  })

  it('needs climbing gear for climbing; the indoor shoes do for belaying', () => {
    expect(needed('climbing', 'pull')).toEqual([
      'towel',
      'shake',
      'shoes',
      'outfit',
      'gloves',
      'climbingGear',
    ])
  })

  it('wants a long outfit for yoga', () => {
    expect(needed('yoga')).toEqual(['towel', 'shake', 'aquaShoes', 'outfitLong'])
  })

  it('keeps choice and packed items in a habit log', () => {
    let log = toggleActivity(undefined, 'yoga')
    log = togglePacked(log, 'towel')
    log = togglePacked(log, 'gloves')
    expect(log.complete).toBe(false)
    const state = readBag(log)
    expect([...state.activities]).toEqual(['yoga'])
    // Packed but no longer needed items stay packed, but do not count.
    expect(bagList(state)).toMatchObject({ packed: 1, total: 4 })
    for (const id of ['shake', 'aquaShoes', 'outfitLong']) log = togglePacked(log, id)
    expect(log.complete).toBe(true)
    expect(toggleActivity(log, 'yoga').done).not.toContain('a:yoga')
  })

  it('marks a day without gym as done, and an activity undoes that', () => {
    let log = setOff(toggleActivity(undefined, 'push'), true)
    expect(log).toEqual({ done: ['off'], complete: true })
    expect(readBag(log)).toMatchObject({ off: true, activities: new Set() })
    log = toggleActivity(log, 'legs')
    expect(readBag(log).off).toBe(false)
    expect(log.done).toEqual(['a:legs'])
    expect(setOff(log, false).done).toEqual([])
  })

  it('suggests the choice of the same weekday in the last weeks', () => {
    const logs = {
      '2026-11-23': { [GYM_BAG_ID]: setActivities(undefined, ['spinning', 'push']) },
      '2026-11-30': { [GYM_BAG_ID]: setOff(undefined, true) },
    }
    // Monday the 30th had no gym, so the Monday before counts.
    expect(suggestActivities(logs, '2026-12-07')).toEqual(['push', 'spinning'])
    expect(suggestActivities(logs, '2026-12-08')).toEqual([])
  })
})
