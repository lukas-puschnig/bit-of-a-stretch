import { translate, type Locale } from '../i18n/translate'
import { orderedWeekdays, weekdayShort, type Weekday } from './date'
import type { Schedule } from './types'

const WORKDAYS: Weekday[] = [1, 2, 3, 4, 5]
const WEEKEND: Weekday[] = [6, 7]
const EVERY_DAY: Weekday[] = [1, 2, 3, 4, 5, 6, 7]

const sameDays = (a: Weekday[], b: Weekday[]) =>
  a.length === b.length && b.every((d) => a.includes(d))

export function describeDays(days: Weekday[], weekStart: Weekday = 1, locale: Locale = 'de') {
  if (days.length === 7) return translate(locale, 'habits.days.daily')
  if (sameDays(days, WORKDAYS)) return translate(locale, 'habits.days.workdays')
  if (sameDays(days, WEEKEND)) return translate(locale, 'habits.days.weekend')
  if (!days.length) return translate(locale, 'habits.days.never')
  return orderedWeekdays(weekStart)
    .filter((d) => days.includes(d))
    .map((d) => weekdayShort(d, locale))
    .join(', ')
}

export function describeSchedule(
  schedule: Schedule,
  weekStart: Weekday = 1,
  locale: Locale = 'de',
) {
  if (schedule.type === 'weekly') return describeDays(schedule.days, weekStart, locale)
  return schedule.every === 1
    ? translate(locale, 'habits.days.daily')
    : translate(locale, 'habits.days.every', { count: schedule.every })
}

export const PRESETS = [
  { label: 'habits.preset.daily', days: EVERY_DAY },
  { label: 'habits.preset.workdays', days: WORKDAYS },
  { label: 'habits.preset.weekend', days: WEEKEND },
] as const
