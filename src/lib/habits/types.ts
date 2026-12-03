import type { DateKey, Weekday } from './date'

/**
 * Habits: recurring routines of small steps, ticked off per day, plus one-off
 * todos. Taken over from the Takt app; the data format stays compatible with
 * its JSON export.
 */

export type Schedule =
  /** On certain weekdays; all seven means daily. */
  | { type: 'weekly'; days: Weekday[] }
  /** Every N days, counted from `start`. */
  | { type: 'interval'; every: number; start: DateKey }

export interface Subtask {
  id: string
  title: string
  /** Emoji shown before the title. */
  emoji?: string
  /** Only on these weekdays; otherwise whenever the habit is due. */
  days?: Weekday[]
  /** Does not count towards "done". */
  optional?: boolean
  /** Time "HH:MM" from which to remind. */
  time?: string
  /** Important: remind every N minutes from `time` until done. */
  nag?: number
}

export interface Habit {
  id: string
  title: string
  notes?: string
  /** Optional time "HH:MM" for orientation, e.g. "07:00". */
  time?: string
  /** Accent from the palette, see colors.ts. */
  color?: string
  /** Reminder at `time`; `every` > 0 repeats every N minutes until done. */
  reminder?: { every: number }
  schedule: Schedule
  subtasks: Subtask[]
  /** The habit applies from this day on (streaks and history start here). */
  createdOn: DateKey
  /** Paused: hidden, history kept. */
  archived?: boolean
}

/** State of a habit on one day. */
export interface HabitLog {
  /** Ticked subtask ids (or SELF for habits without subtasks). */
  done: string[]
  /** Snapshot when ticking, so later edits to the steps do not rewrite history. */
  complete: boolean
}

export type DayLogs = Record<DateKey, Record<string, HabitLog>>

/** Placeholder id for habits without subtasks. */
export const SELF = '_self'

/** A one-off task, as opposed to a habit. */
export interface Todo {
  id: string
  title: string
  notes?: string
  /** Planned day; without one it is "someday". */
  day?: DateKey
  /** Day it was done. */
  doneOn?: DateKey
  /** Reminder as local "YYYY-MM-DDTHH:MM" (Android app only). */
  remindAt?: string
  createdOn: DateKey
}

export interface HabitSettings {
  /** Hour at which a new day starts (0–6); until then the night counts to the day before. */
  dayStartHour: number
  weekStart: Weekday
  /** Collapse finished habits. */
  collapseDone: boolean
  /** Daily reminder of open items, "HH:MM" or empty = off (Android app). */
  dailyReminder: string
  /** Count habits in the daily reminder. */
  summaryRoutines: boolean
  /** Todo reminders stay until the todo is done. */
  stickyReminders: boolean
  /** Show the gym bag packing list next to the todos. */
  gymBag: boolean
  /** Weekdays with gym; on the others the gym bag starts folded as a day without gym. */
  gymDays: Weekday[]
}

export const DEFAULT_HABIT_SETTINGS: HabitSettings = {
  dayStartHour: 3,
  weekStart: 1,
  collapseDone: true,
  dailyReminder: '',
  summaryRoutines: true,
  stickyReminders: true,
  gymBag: true,
  gymDays: [1, 2, 3, 4, 5, 6, 7],
}
