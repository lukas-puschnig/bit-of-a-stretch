import { describe, expect, it } from 'vitest'
import { catalogLifts } from './catalog'
import { parseCsv, parseHevy, parseHevyDate, templatesFromHistory } from './hevy'
import type { Template } from './types'

const HEADER =
  '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"'

const CSV = [
  HEADER,
  '"Pull","25 Nov 2026, 20:16","25 Nov 2026, 20:56","","Pull Up",,"",0,"normal",,12,,,8',
  '"Pull","25 Nov 2026, 20:16","25 Nov 2026, 20:56","","Pull Up",,"",1,"normal",,9,,,8.5',
  '"Pull","25 Nov 2026, 20:16","25 Nov 2026, 20:56","","Deadlift (Trap bar)",,"",0,"warmup",30,10,,,7.5',
  '"Pull","25 Nov 2026, 20:16","25 Nov 2026, 20:56","","Mystery Machine",,"Sitz 3, ""hoch""",0,"normal",12.5,10,,,',
  '"Pull","6 Nov 2026, 19:18","6 Nov 2026, 19:58","","Face Pull",,"",0,"normal",60,12,,,7.5',
  '"Legs","9 Nov 2026, 19:30","9 Nov 2026, 20:00","","Leg Press Horizontal (Machine)",,"lehne 5",0,"normal",120,15,,,6',
].join('\n')

const lifts = [...catalogLifts('de'), ...catalogLifts('en')]

describe('parseCsv', () => {
  it('handles quotes, doubled quotes and empty fields', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n,,x\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['', '', 'x'],
    ])
  })
})

describe('parseHevyDate', () => {
  it('reads the Hevy format as local time', () => {
    expect(parseHevyDate('25 Nov 2026, 20:16')).toBe(new Date(2026, 10, 25, 20, 16).getTime())
  })
})

describe('parseHevy', () => {
  const result = parseHevy(CSV, lifts)

  it('groups rows into workouts, newest first', () => {
    expect(result.workouts.map((w) => w.name)).toEqual(['Pull', 'Legs', 'Pull'])
    const pull = result.workouts[0]!
    expect(pull.endedAt! - pull.startedAt).toBe(40 * 60_000)
    expect(pull.exercises.map((e) => e.liftId)).toEqual([
      'pull-up',
      'trap-bar-deadlift',
      'hevy-mystery-machine',
    ])
    expect(pull.exercises[0]!.sets.map((s) => [s.reps, s.rpe, s.done])).toEqual([
      [12, 8, true],
      [9, 8.5, true],
    ])
    expect(pull.exercises[1]!.sets[0]).toMatchObject({ kind: 'warmup', weight: 30, reps: 10 })
    expect(pull.exercises[2]!.notes).toBe('Sitz 3, "hoch"')
  })

  it('creates unknown exercises once, tracking what was logged', () => {
    expect(result.lifts).toEqual([
      {
        id: 'hevy-mystery-machine',
        name: 'Mystery Machine',
        muscle: 'fullBody',
        tracking: 'weightReps',
        custom: true,
      },
    ])
  })

  it('gives stable ids, so a second import merges', () => {
    expect(parseHevy(CSV, lifts).workouts.map((w) => w.id)).toEqual(
      result.workouts.map((w) => w.id),
    )
  })

  it('rejects other files', () => {
    expect(() => parseHevy('a,b\n1,2', lifts)).toThrow()
  })
})

describe('templatesFromHistory', () => {
  const { workouts } = parseHevy(CSV, lifts)
  const existing: Template[] = [
    {
      id: 'starter-pull',
      name: 'pull',
      exercises: [
        { id: 'a', liftId: 'face-pull', rest: 60, sets: [] },
        { id: 'b', liftId: 'chin-tuck', sets: [] },
        { id: 'c', liftId: 'pull-up', rest: 120, sets: [] },
      ],
    },
  ]
  const result = templatesFromHistory(workouts, existing)

  it('plans each workout name from its latest session', () => {
    const pull = result.templates.find((t) => t.id === 'starter-pull')!
    expect(pull.name).toBe('pull')
    // Face pull was dropped in the latest session; chin tuck never was in Hevy.
    expect(pull.exercises.map((e) => e.liftId)).toEqual([
      'pull-up',
      'trap-bar-deadlift',
      'hevy-mystery-machine',
      'chin-tuck',
    ])
    expect(pull.exercises[0]!.rest).toBe(120)
    // As many sets as last time, without values: those come from the last time.
    expect(pull.exercises[0]!.sets.map((s) => [s.reps, s.done])).toEqual([
      [undefined, false],
      [undefined, false],
    ])
    expect(result.templates.map((t) => t.name)).toContain('Legs')
  })

  it('links the workouts to their template', () => {
    expect(result.workouts.filter((w) => w.templateId === 'starter-pull')).toHaveLength(2)
  })
})
