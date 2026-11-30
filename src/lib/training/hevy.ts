import type {
  Lift,
  SetKind,
  Template,
  Tracking,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from './types'
import { templateFromWorkout, uid } from './workout'

/**
 * Import of the CSV export of Hevy ("Export workouts" in its settings): one row
 * per set. Ids are derived from the start time, so importing the same export
 * again updates instead of duplicating.
 */

/** Hevy exercise titles (lower case) → catalog ids. */
const HEVY_LIFTS: Record<string, string> = {
  'jefferson curls': 'jefferson-curl',
  'jefferson curl': 'jefferson-curl',
  'pull up': 'pull-up',
  'chin up': 'chin-up',
  'deadlift (trap bar)': 'trap-bar-deadlift',
  'deadlift (barbell)': 'deadlift',
  'romanian deadlift (barbell)': 'romanian-deadlift',
  'rear delt reverse fly (machine)': 'reverse-fly',
  'lat pulldown (cable)': 'lat-pulldown',
  'seated cable row - v grip (cable)': 'cable-row',
  'seated cable row - bar grip': 'cable-row',
  'bicep curl (dumbbell)': 'biceps-curl',
  'bicep curl (barbell)': 'barbell-curl',
  'hammer curl (dumbbell)': 'hammer-curl',
  'face pull': 'face-pull',
  'back extension (machine)': 'back-extension-machine',
  'back extension (hyperextension)': 'back-extension',
  'crunch (machine)': 'crunch-machine',
  crunch: 'crunch',
  'side bend (machine)': 'side-bend-machine',
  'torso rotation': 'torso-rotation',
  'chest dip': 'dip',
  'triceps dip': 'dip',
  'chest press (machine)': 'chest-press-machine',
  'seated shoulder press (machine)': 'shoulder-press-machine',
  'shoulder press (dumbbell)': 'shoulder-press-db',
  'overhead press (barbell)': 'overhead-press',
  'butterfly (pec deck)': 'chest-fly',
  'chest fly (machine)': 'chest-fly',
  'lateral raise (dumbbell)': 'lateral-raise',
  'front raise (dumbbell)': 'front-raise',
  'triceps pushdown': 'triceps-pushdown',
  'bench press (barbell)': 'bench-press',
  'bench press (dumbbell)': 'bench-press-db',
  'incline bench press (dumbbell)': 'incline-bench-db',
  'push up': 'push-up',
  'leg press horizontal (machine)': 'leg-press',
  'leg press (machine)': 'leg-press',
  'seated leg curl (machine)': 'leg-curl',
  'lying leg curl (machine)': 'leg-curl',
  'leg extension (machine)': 'leg-extension',
  'standing calf raise (machine)': 'calf-raise',
  'hip adduction (machine)': 'hip-adduction',
  'hip abduction (machine)': 'hip-abduction',
  'squat (barbell)': 'squat',
  'goblet squat': 'goblet-squat',
  'hip thrust (barbell)': 'hip-thrust',
  plank: 'plank',
}

const SET_TYPES: Record<string, SetKind> = {
  warmup: 'warmup',
  dropset: 'drop',
  failure: 'failure',
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** RFC 4180 CSV: quoted fields with doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      if (row.some((f) => f !== '')) rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  row.push(field)
  if (row.some((f) => f !== '')) rows.push(row)
  return rows
}

/** "25 Nov 2026, 20:16" (local time) or anything `Date` understands; NaN otherwise. */
export function parseHevyDate(text: string): number {
  const match = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})/.exec(text.trim())
  if (match) {
    const month = MONTHS.indexOf(match[2]!.toLowerCase())
    if (month >= 0) {
      return new Date(+match[3]!, month, +match[1]!, +match[4]!, +match[5]!).getTime()
    }
  }
  return Date.parse(text)
}

const num = (text: string | undefined): number | undefined => {
  if (text === undefined || text.trim() === '') return undefined
  const value = Number(text.replace(',', '.'))
  return Number.isFinite(value) && value >= 0 ? value : undefined
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export interface HevyImport {
  workouts: Workout[]
  /** Exercises not found in the app, created as custom ones. */
  lifts: Lift[]
}

export class HevyFormatError extends Error {}

/**
 * Turns a Hevy export into workouts. `known` are the app's exercises (catalog
 * in any language plus custom ones); unknown titles become custom exercises.
 */
export function parseHevy(text: string, known: readonly Lift[]): HevyImport {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''))
  const col = new Map((header ?? []).map((name, i) => [name.trim(), i]))
  for (const required of ['title', 'start_time', 'exercise_title']) {
    if (!col.has(required)) throw new HevyFormatError(required)
  }
  const get = (row: string[], name: string) => {
    const i = col.get(name)
    return i === undefined ? undefined : row[i]
  }

  const byName = new Map(known.map((l) => [l.name.toLowerCase(), l.id]))
  const ids = new Set(known.map((l) => l.id))
  const created = new Map<string, Lift>()

  const liftFor = (title: string, rows: string[][]): string => {
    const key = title.trim().toLowerCase()
    const mapped = HEVY_LIFTS[key]
    if (mapped && ids.has(mapped)) return mapped
    const named = byName.get(key)
    if (named) return named
    const id = `hevy-${slug(title)}`
    if (ids.has(id)) return id
    if (!created.has(id)) {
      const has = (field: string) => rows.some((r) => num(get(r, field)) !== undefined)
      const tracking: Tracking = has('distance_km')
        ? 'distanceDuration'
        : has('duration_seconds') && !has('reps')
          ? 'duration'
          : rows.some((r) => (num(get(r, 'weight_kg')) ?? 0) > 0)
            ? 'weightReps'
            : 'reps'
      created.set(id, { id, name: title.trim(), muscle: 'fullBody', tracking, custom: true })
    }
    return id
  }

  // Rows grouped by workout (start time and title), in file order.
  const groups = new Map<string, string[][]>()
  for (const row of rows) {
    const key = `${get(row, 'start_time')}|${get(row, 'title')}`
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }

  const titles = new Map<string, string[][]>()
  for (const row of rows) {
    const title = get(row, 'exercise_title') ?? ''
    const list = titles.get(title)
    if (list) list.push(row)
    else titles.set(title, [row])
  }

  const workouts: Workout[] = []
  for (const group of groups.values()) {
    const first = group[0]!
    const startedAt = parseHevyDate(get(first, 'start_time') ?? '')
    if (!Number.isFinite(startedAt)) continue
    const endedAt = parseHevyDate(get(first, 'end_time') ?? '')
    const id = `hevy-${startedAt}`

    // Consecutive rows of the same exercise form one block.
    const exercises: WorkoutExercise[] = []
    let current: { title: string; block: WorkoutExercise } | undefined
    for (const row of group) {
      const title = get(row, 'exercise_title') ?? ''
      if (!title.trim()) continue
      if (!current || current.title !== title) {
        const notes = get(row, 'exercise_notes')?.trim()
        const block: WorkoutExercise = {
          id: `${id}-${exercises.length}`,
          liftId: liftFor(title, titles.get(title) ?? []),
          ...(notes && { notes }),
          sets: [],
        }
        exercises.push(block)
        current = { title, block }
      }
      const block = current.block
      const values = {
        weight: num(get(row, 'weight_kg')),
        reps: num(get(row, 'reps')),
        duration: num(get(row, 'duration_seconds')),
        distance: num(get(row, 'distance_km')),
        rpe: num(get(row, 'rpe')),
      }
      const set: WorkoutSet = {
        id: `${block.id}-${block.sets.length}`,
        kind: SET_TYPES[get(row, 'set_type') ?? ''] ?? 'normal',
        done: true,
      }
      for (const [key, value] of Object.entries(values)) {
        if (value !== undefined) set[key as keyof typeof values] = value
      }
      if (set.reps !== undefined) set.reps = Math.round(set.reps)
      block.sets.push(set)
    }
    if (!exercises.length) continue

    const notes = get(first, 'description')?.trim()
    workouts.push({
      id,
      name: (get(first, 'title') ?? '').trim() || 'Workout',
      startedAt,
      ...(Number.isFinite(endedAt) && endedAt > startedAt && { endedAt }),
      ...(notes && { notes }),
      exercises,
    })
  }

  if (!workouts.length) throw new HevyFormatError('empty')
  workouts.sort((a, b) => b.startedAt - a.startedAt)
  return { workouts, lifts: [...created.values()] }
}

/**
 * Plans one template per workout name from its latest session, so the next
 * workout starts with the values of the last one. An existing template of that
 * name is updated in place; its exercises that never appear in the imported
 * history (added in the app only) are kept at the end. Returns the templates
 * and the workouts linked to them.
 */
export function templatesFromHistory(
  imported: readonly Workout[],
  existing: readonly Template[],
): { templates: Template[]; workouts: Workout[] } {
  const seen = new Set(imported.flatMap((w) => w.exercises.map((e) => e.liftId)))
  const latest = new Map<string, Workout>()
  for (const workout of imported) {
    const key = workout.name.toLowerCase()
    const known = latest.get(key)
    if (!known || workout.startedAt > known.startedAt) latest.set(key, workout)
  }

  const templates: Template[] = []
  const idByName = new Map<string, string>()
  for (const [key, workout] of latest) {
    const before = existing.find((t) => t.name.toLowerCase() === key)
    const template = templateFromWorkout(workout, before?.id ?? uid())
    if (before) {
      template.name = before.name
      if (before.notes) template.notes = before.notes
      const extra = before.exercises.filter((e) => !seen.has(e.liftId))
      template.exercises.push(...structuredClone(extra))
      // Rest set per exercise in the app carries over.
      for (const exercise of template.exercises) {
        const rest = before.exercises.find((e) => e.liftId === exercise.liftId)?.rest
        if (rest !== undefined) exercise.rest = rest
      }
    }
    templates.push(template)
    idByName.set(key, template.id)
  }

  const workouts = imported.map((w) => {
    const templateId = idByName.get(w.name.toLowerCase())
    return templateId ? { ...w, templateId } : w
  })
  return { templates, workouts }
}
