import lifts from '../../data/lifts.json'
import type { Locale } from '../i18n/translate'
import type { Lift } from './types'
import { parseLift } from './validation'

/**
 * Built-in workout exercises in the given language. They are not stored, so
 * they follow the language switch and catalog updates; only custom ones are.
 */
export function catalogLifts(locale: Locale): Lift[] {
  return lifts.map((lift, i) => parseLift({ ...lift, name: lift.name[locale] }, `lifts[${i}]`))
}
