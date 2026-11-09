import { t } from './i18n/i18n.svelte'
import { formatDuration } from './util/format'

/** One side of an exercise: "45 s", or "5 × 5 s" with repetitions. */
export function holdLabel(duration: number, reps = 1): string {
  const time = formatDuration(duration)
  return reps > 1 ? t('timing.reps', { reps, duration: time }) : time
}

/** "5 × 5 s" or "Left + right · 5 × 5 s each". */
export function timingLabel(timing: { duration: number; bilateral: boolean; reps?: number }) {
  const hold = holdLabel(timing.duration, timing.reps)
  return timing.bilateral ? t('entry.bilateral', { duration: hold }) : hold
}
