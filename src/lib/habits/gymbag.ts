import type { HabitLog } from './types'

/**
 * Packing list for the gym: pick what is on today, and the list shows what to
 * take. Items not needed stay visible but greyed out. The day's choice and the
 * packed items are kept as a habit log under GYM_BAG_ID, so they sync like
 * any ticked habit.
 */

export const GYM_BAG_ID = '_gymbag'

export const ACTIVITIES = ['push', 'pull', 'core', 'legs', 'spinning', 'climbing', 'yoga'] as const

export type Activity = (typeof ACTIVITIES)[number]

export type BagItemId =
  | 'towel'
  | 'shake'
  | 'aquaShoes'
  | 'shoes'
  | 'outfit'
  | 'outfitLong'
  | 'gloves'
  | 'bike'
  | 'bottle'
  | 'climbingGear'
  | 'belayShoes'

export interface BagItem {
  id: BagItemId
  emoji: string
  /** Whether the item is needed for this choice of activities. */
  needed: (on: ReadonlySet<Activity>) => boolean
}

const any = (on: ReadonlySet<Activity>, ...activities: Activity[]) =>
  activities.some((a) => on.has(a))

/** In packing order; the label is `habits.gym.item.<id>`. */
export const BAG_ITEMS: readonly BagItem[] = [
  { id: 'towel', emoji: '🧺', needed: () => true },
  { id: 'shake', emoji: '🥤', needed: () => true },
  { id: 'aquaShoes', emoji: '🩴', needed: (on) => !any(on, 'spinning', 'climbing') },
  { id: 'shoes', emoji: '👟', needed: (on) => any(on, 'spinning', 'climbing') },
  { id: 'outfit', emoji: '👕', needed: (on) => !on.has('yoga') },
  { id: 'outfitLong', emoji: '🧘', needed: (on) => on.has('yoga') },
  { id: 'gloves', emoji: '🧤', needed: (on) => any(on, 'push', 'pull') },
  { id: 'bike', emoji: '🚴', needed: (on) => on.has('spinning') },
  { id: 'bottle', emoji: '💧', needed: (on) => on.has('spinning') },
  { id: 'climbingGear', emoji: '🧗', needed: (on) => on.has('climbing') },
  { id: 'belayShoes', emoji: '🥾', needed: (on) => on.has('climbing') },
]

const ACTIVITY = 'a:'
const PACKED = 'p:'

export interface BagState {
  activities: Set<Activity>
  packed: Set<string>
}

export function readBag(log: HabitLog | undefined): BagState {
  const activities = new Set<Activity>()
  const packed = new Set<string>()
  for (const entry of log?.done ?? []) {
    if (entry.startsWith(ACTIVITY)) {
      const activity = ACTIVITIES.find((a) => a === entry.slice(ACTIVITY.length))
      if (activity) activities.add(activity)
    } else if (entry.startsWith(PACKED)) packed.add(entry.slice(PACKED.length))
  }
  return { activities, packed }
}

/** Items split by whether today's choice needs them, each in packing order. */
export function bagList(state: BagState) {
  const needed = BAG_ITEMS.filter((item) => item.needed(state.activities))
  const packed = needed.filter((item) => state.packed.has(item.id)).length
  return {
    items: BAG_ITEMS.map((item) => ({
      ...item,
      isNeeded: item.needed(state.activities),
      isPacked: state.packed.has(item.id),
    })),
    packed,
    total: needed.length,
  }
}

export function writeBag(state: BagState): HabitLog {
  const { packed, total } = bagList(state)
  return {
    done: [
      ...ACTIVITIES.filter((a) => state.activities.has(a)).map((a) => ACTIVITY + a),
      ...BAG_ITEMS.filter((i) => state.packed.has(i.id)).map((i) => PACKED + i.id),
    ],
    complete: state.activities.size > 0 && packed === total,
  }
}

export function toggleActivity(log: HabitLog | undefined, activity: Activity): HabitLog {
  const state = readBag(log)
  if (!state.activities.delete(activity)) state.activities.add(activity)
  return writeBag(state)
}

export function togglePacked(log: HabitLog | undefined, itemId: string): HabitLog {
  const state = readBag(log)
  if (!state.packed.delete(itemId)) state.packed.add(itemId)
  return writeBag(state)
}
