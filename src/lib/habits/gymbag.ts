import { addDays, type DateKey } from './date'
import type { DayLogs, HabitLog } from './types'

/**
 * Packing list for the gym: pick what is on today, and the list shows what to
 * take. Items not needed stay visible but greyed out. A day can also be marked
 * as one without gym; weekdays that are not gym days (settings) start that way.
 * The day's choice and the packed items are kept as a habit log under
 * GYM_BAG_ID, so they sync like any ticked habit.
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

export interface BagItem {
  id: BagItemId
  emoji: string
  /** Whether the item is needed for this choice of activities. */
  needed: (on: ReadonlySet<Activity>) => boolean
}

const any = (on: ReadonlySet<Activity>, ...activities: Activity[]) =>
  activities.some((a) => on.has(a))

/**
 * In packing order; the label is `habits.gym.item.<id>`. Spinning and the
 * climbing hall want clean indoor shoes; the same pair does for belaying.
 */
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
]

const ACTIVITY = 'a:'
const PACKED = 'p:'
/** Marks a day without gym. */
const OFF = 'off'

export interface BagState {
  activities: Set<Activity>
  packed: Set<string>
  /** No gym on this day. */
  off: boolean
}

export function readBag(log: HabitLog | undefined): BagState {
  const activities = new Set<Activity>()
  const packed = new Set<string>()
  let off = false
  for (const entry of log?.done ?? []) {
    if (entry === OFF) off = true
    else if (entry.startsWith(ACTIVITY)) {
      const activity = ACTIVITIES.find((a) => a === entry.slice(ACTIVITY.length))
      if (activity) activities.add(activity)
    } else if (entry.startsWith(PACKED)) packed.add(entry.slice(PACKED.length))
  }
  return { activities, packed, off }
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
  const off = state.off && state.activities.size === 0
  return {
    done: [
      ...(off ? [OFF] : []),
      ...ACTIVITIES.filter((a) => state.activities.has(a)).map((a) => ACTIVITY + a),
      ...BAG_ITEMS.filter((i) => state.packed.has(i.id)).map((i) => PACKED + i.id),
    ],
    complete: off || (state.activities.size > 0 && packed === total),
  }
}

/** Choosing an activity makes the day a gym day again. */
export function toggleActivity(log: HabitLog | undefined, activity: Activity): HabitLog {
  const state = readBag(log)
  if (!state.activities.delete(activity)) state.activities.add(activity)
  state.off = false
  return writeBag(state)
}

/** Takes over a whole choice, e.g. the one suggested from last week. */
export function setActivities(log: HabitLog | undefined, activities: readonly Activity[]) {
  return writeBag({ ...readBag(log), activities: new Set(activities), off: false })
}

/** Marks the day as one without gym, or undoes that; clears the choice. */
export function setOff(log: HabitLog | undefined, off: boolean): HabitLog {
  return writeBag({ ...readBag(log), activities: new Set(), off })
}

export function togglePacked(log: HabitLog | undefined, itemId: string): HabitLog {
  const state = readBag(log)
  if (!state.packed.delete(itemId)) state.packed.add(itemId)
  return writeBag(state)
}

/** The choice of the same weekday in the last four weeks, newest first; for a one-tap repeat. */
export function suggestActivities(logs: DayLogs, day: DateKey): Activity[] {
  for (let weeks = 1; weeks <= 4; weeks++) {
    const { activities } = readBag(logs[addDays(day, -7 * weeks)]?.[GYM_BAG_ID])
    if (activities.size) return ACTIVITIES.filter((a) => activities.has(a))
  }
  return []
}
