import type { MessageKey } from '../i18n/messages'
import { translate, type Locale, type MessageParams } from '../i18n/translate'
import type { Plan, ResolvedEntry } from '../model/types'
import type { TimerEvent } from '../timer/engine'

/**
 * What to say for a timer event, or nothing. Exercises are announced during
 * the prep or rest before them, so the start of the stretch itself stays quiet.
 * The end is marked by the gong alone.
 */
export function announcement(event: TimerEvent, plan: Plan, locale: Locale): string | undefined {
  if (event.type !== 'phaseStart') return undefined
  const say = (key: MessageKey, params: MessageParams = {}) => translate(locale, key, params)

  const phase = plan.phases[event.index]
  const entry = phase && plan.entries[phase.entryIndex]
  if (!phase || !entry) return undefined
  const intro = (prefix: 'next' | 'now') => {
    const params = { name: entry.exercise.name, reps: entry.reps }
    return say(`voice.${prefix}${variant(entry)}`, params)
  }

  switch (phase.kind) {
    case 'prep':
    case 'rest':
      return intro('next')
    case 'switch':
      return say('voice.switch')
    case 'relax':
      return undefined
    case 'work': {
      // Only when no prep or rest announced it, e.g. with zero rest between exercises.
      const before = plan.phases[event.index - 1]
      if (before && before.kind !== 'work') return undefined
      if (before && before.entryIndex === phase.entryIndex) return undefined
      return intro('now')
    }
  }
}

function variant(entry: ResolvedEntry): '' | 'Left' | 'Reps' | 'LeftReps' {
  if (entry.bilateral) return entry.reps > 1 ? 'LeftReps' : 'Left'
  return entry.reps > 1 ? 'Reps' : ''
}
