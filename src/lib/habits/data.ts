import type { DateKey, Weekday } from './date'
import {
  DEFAULT_HABIT_SETTINGS,
  type DayLogs,
  type Habit,
  type HabitLog,
  type HabitSettings,
  type Todo,
} from './types'

/** Everything of the habits section, as stored in backups. */
export interface HabitData {
  habits: Habit[]
  logs: DayLogs
  todos: Todo[]
  settings: HabitSettings
}

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isDateKey = (value: unknown): value is DateKey =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{2}:\d{2}$/.test(value)

const isWeekday = (value: unknown): value is Weekday =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined)

/** Drops keys whose value is undefined so stored objects stay minimal. */
function compact<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T
}

function weekdays(value: unknown): Weekday[] | undefined {
  if (!Array.isArray(value)) return undefined
  const days = [...new Set(value.filter(isWeekday))].sort()
  return days.length ? days : undefined
}

function parseHabit(value: unknown): Habit | undefined {
  if (!isObject(value) || !text(value.id) || !text(value.title)) return undefined
  const raw = isObject(value.schedule) ? value.schedule : {}
  const every = typeof raw.every === 'number' && raw.every >= 1 ? Math.floor(raw.every) : 1
  const createdOn = isDateKey(value.createdOn) ? value.createdOn : '2000-01-01'
  const schedule: Habit['schedule'] =
    raw.type === 'interval'
      ? { type: 'interval', every, start: isDateKey(raw.start) ? raw.start : createdOn }
      : { type: 'weekly', days: weekdays(raw.days) ?? [1, 2, 3, 4, 5, 6, 7] }
  const reminder =
    isObject(value.reminder) && typeof value.reminder.every === 'number'
      ? { every: Math.max(0, Math.floor(value.reminder.every)) }
      : undefined
  const subtasks = (Array.isArray(value.subtasks) ? value.subtasks : []).flatMap((s) => {
    if (!isObject(s) || !text(s.id) || !text(s.title)) return []
    return [
      compact({
        id: s.id as string,
        title: s.title as string,
        emoji: text(s.emoji),
        days: weekdays(s.days),
        optional: s.optional === true ? true : undefined,
        time: isTime(s.time) ? s.time : undefined,
        nag: typeof s.nag === 'number' && s.nag > 0 ? s.nag : undefined,
      }),
    ]
  })
  return compact({
    id: value.id as string,
    title: value.title as string,
    notes: text(value.notes),
    time: isTime(value.time) ? value.time : undefined,
    color: text(value.color),
    reminder,
    schedule,
    subtasks,
    createdOn,
    archived: value.archived === true ? true : undefined,
  })
}

function parseLog(value: unknown): HabitLog | undefined {
  if (!isObject(value) || !Array.isArray(value.done)) return undefined
  const done = value.done.filter((id): id is string => typeof id === 'string')
  return done.length ? { done, complete: value.complete === true } : undefined
}

function parseLogs(value: unknown): DayLogs {
  const logs: DayLogs = {}
  if (!isObject(value)) return logs
  for (const [day, entries] of Object.entries(value)) {
    if (!isDateKey(day) || !isObject(entries)) continue
    for (const [id, raw] of Object.entries(entries)) {
      const log = parseLog(raw)
      if (log) (logs[day] ??= {})[id] = log
    }
  }
  return logs
}

function parseTodo(value: unknown): Todo | undefined {
  if (!isObject(value) || !text(value.id) || !text(value.title)) return undefined
  return compact({
    id: value.id as string,
    title: value.title as string,
    notes: text(value.notes),
    day: isDateKey(value.day) ? value.day : undefined,
    doneOn: isDateKey(value.doneOn) ? value.doneOn : undefined,
    remindAt:
      typeof value.remindAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value.remindAt)
        ? value.remindAt
        : undefined,
    createdOn: isDateKey(value.createdOn) ? value.createdOn : '2000-01-01',
  })
}

export function parseHabitSettings(value: unknown): HabitSettings {
  const s = isObject(value) ? value : {}
  const d = DEFAULT_HABIT_SETTINGS
  const hour = s.dayStartHour
  return {
    dayStartHour:
      typeof hour === 'number' && Number.isInteger(hour) && hour >= 0 && hour <= 6
        ? hour
        : d.dayStartHour,
    weekStart: s.weekStart === 7 ? 7 : s.weekStart === 1 ? 1 : d.weekStart,
    collapseDone: typeof s.collapseDone === 'boolean' ? s.collapseDone : d.collapseDone,
    dailyReminder: isTime(s.dailyReminder) ? s.dailyReminder : '',
    summaryRoutines: typeof s.summaryRoutines === 'boolean' ? s.summaryRoutines : d.summaryRoutines,
    stickyReminders: typeof s.stickyReminders === 'boolean' ? s.stickyReminders : d.stickyReminders,
    gymBag: typeof s.gymBag === 'boolean' ? s.gymBag : d.gymBag,
    gymDays: Array.isArray(s.gymDays)
      ? [...new Set(s.gymDays.filter(isWeekday))].sort()
      : [...d.gymDays],
  }
}

/**
 * Reads habit data leniently: broken entries are skipped instead of failing
 * the whole import. Accepts both this app's `habits` section and a Takt export,
 * whose routines are this app's habits.
 */
export function parseHabitData(value: unknown): HabitData | undefined {
  if (!isObject(value)) return undefined
  const list = Array.isArray(value.habits)
    ? value.habits
    : Array.isArray(value.routines)
      ? value.routines
      : undefined
  if (!list) return undefined
  const ids = new Set<string>()
  const unique = <T extends { id: string }>(item: T | undefined): item is T =>
    !!item && !ids.has(item.id) && !!ids.add(item.id)
  const habits = list.map(parseHabit).filter(unique)
  ids.clear()
  const todos = (Array.isArray(value.todos) ? value.todos : []).map(parseTodo).filter(unique)
  return {
    habits,
    logs: parseLogs(value.logs),
    todos,
    settings: parseHabitSettings(value.settings),
  }
}

/** A Takt export (`version: 1` with `routines` and `logs`). */
export function parseTaktExport(value: unknown): HabitData | undefined {
  if (!isObject(value) || value.version !== 1 || !Array.isArray(value.routines)) return undefined
  return parseHabitData(value)
}
