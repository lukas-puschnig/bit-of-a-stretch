import { i18n, t } from '../i18n/i18n.svelte'
import { router } from '../router.svelte'
import { training } from '../stores/training.svelte'
import type { Template, Workout } from './types'

/** "Morning workout" etc., by the hour it starts. */
export function defaultWorkoutName(date = new Date()): string {
  const hour = date.getHours()
  if (hour >= 5 && hour < 11) return t('workout.morning')
  if (hour >= 11 && hour < 14) return t('workout.midday')
  if (hour >= 14 && hour < 18) return t('workout.afternoon')
  return t('workout.evening')
}

/** Starts a workout and opens it; asks first if one is already running. */
export function beginWorkout(from?: Template | Workout) {
  if (training.active && !confirm(t('training.confirmReplace'))) return
  training.start(from, defaultWorkoutName())
  router.go({ name: 'workout' })
}

export function formatVolume(kg: number): string {
  return `${Math.round(kg).toLocaleString(i18n.locale)} kg`
}

/** "12k kg" for chart axes. */
export function formatVolumeShort(kg: number): string {
  return `${new Intl.NumberFormat(i18n.locale, { notation: 'compact', maximumFractionDigits: 1 }).format(kg)} kg`
}

export function formatDate(ms: number, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(i18n.locale, options).format(ms)
}

export function startOfDay(ms = Date.now()): number {
  return new Date(ms).setHours(0, 0, 0, 0)
}

/** Midnight of the Monday of the current week. */
export function startOfWeek(ms = Date.now()): number {
  const day = new Date(startOfDay(ms))
  return day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
}

/** Midnight of each day of the current week, Monday first. */
export function weekDays(ms = Date.now()): number[] {
  const monday = startOfWeek(ms)
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday)
    return day.setDate(day.getDate() + i)
  })
}

/** "Today", "Yesterday" or a short date. */
export function relativeDay(ms: number, now = Date.now()): string {
  const day = (x: number) => Math.floor((x - new Date(x).getTimezoneOffset() * 60000) / 864e5)
  const diff = day(now) - day(ms)
  if (diff < 2) {
    return new Intl.RelativeTimeFormat(i18n.locale, { numeric: 'auto' }).format(-diff, 'day')
  }
  return formatDate(ms, { day: 'numeric', month: 'short' })
}
