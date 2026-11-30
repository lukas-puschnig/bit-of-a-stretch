import lifts from '../../data/lifts.json'
import templates from '../../data/templates.json'
import type { Locale } from '../i18n/translate'
import type { Lift, Template } from './types'
import { parseLift } from './validation'
import { newSet, uid } from './workout'

/**
 * Built-in workout exercises in the given language. They are not stored, so
 * they follow the language switch and catalog updates; only custom ones are.
 */
export function catalogLifts(locale: Locale): Lift[] {
  return lifts.map((lift, i) => parseLift({ ...lift, name: lift.name[locale] }, `lifts[${i}]`))
}

/** Starter templates; each set is [kg, reps], null where nothing is planned. */
export function starterTemplates(): Template[] {
  return templates.map((template) => ({
    id: template.id,
    name: template.name,
    exercises: template.exercises.map((exercise) => ({
      id: uid(),
      liftId: exercise.liftId,
      ...('notes' in exercise && exercise.notes && { notes: exercise.notes }),
      sets: exercise.sets.map(([weight, reps]) =>
        newSet({ ...(weight != null && { weight }), ...(reps != null && { reps }) }),
      ),
    })),
  }))
}
