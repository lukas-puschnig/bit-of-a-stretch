import { describe, expect, it } from 'vitest'
import { bagList, readBag, toggleActivity, togglePacked, type Activity } from './gymbag'

const needed = (...activities: Activity[]) =>
  bagList({ activities: new Set(activities), packed: new Set() })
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

  it('needs climbing gear and belay shoes for climbing', () => {
    expect(needed('climbing', 'pull')).toEqual([
      'towel',
      'shake',
      'shoes',
      'outfit',
      'gloves',
      'climbingGear',
      'belayShoes',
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
})
