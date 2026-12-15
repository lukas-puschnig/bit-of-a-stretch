import { mergeBy } from '../model/backup'
import { openStorage, type Storage } from '../storage/db'
import { catalogLifts, starterTemplates } from '../training/catalog'
import type { Lift, Template, Workout } from '../training/types'
import { parseHevy, templatesFromHistory } from '../training/hevy'
import type { TrainingData } from '../training/validation'
import {
  combineTemplate,
  emptyWorkout,
  finishWorkout,
  templateFromWorkout,
  uid,
  workoutFromTemplate,
  workoutParts,
} from '../training/workout'
import { freeName } from '../util/format'
import { i18n } from '../i18n/i18n.svelte'
import { library, type ImportMode } from './library.svelte'

/** Writes of the running workout are batched while typing. */
const SAVE_DELAY_MS = 400

/**
 * Workout tracking state: custom exercises, templates, history and the
 * running workout. Every change is written through to IndexedDB; the running
 * workout is saved continuously so a reload or crash loses nothing.
 */
class Training {
  customLifts = $state<Lift[]>([])
  templates = $state<Template[]>([])
  /** Finished workouts, newest first. */
  workouts = $state<Workout[]>([])
  active = $state<Workout>()
  ready = $state(false)

  /** Catalog (in the current language) plus custom exercises, by name. */
  readonly lifts = $derived(
    [...catalogLifts(i18n.locale), ...this.customLifts].sort((a, b) =>
      a.name.localeCompare(b.name, i18n.locale),
    ),
  )
  readonly liftById = $derived(new Map(this.lifts.map((l) => [l.id, l])))

  /** The share of the body weight (settings) that a body-weight exercise moves, else 0; see BodyLoad. */
  readonly bodyLoad = (liftId: string): number => {
    const lift = this.liftById.get(liftId)
    if (lift?.tracking !== 'reps' || !lift.bodyWeightShare) return 0
    return (library.settings.bodyWeight ?? 0) * lift.bodyWeightShare
  }

  /**
   * The lasting note of an exercise, such as a machine's seat setting. Until
   * one is written, the newest note from a workout or template stands in.
   */
  liftNote(liftId: string): string {
    const notes = library.settings.liftNotes
    if (liftId in notes) return notes[liftId]!
    const from = (list: readonly { exercises: { liftId: string; notes?: string }[] }[]) =>
      list.flatMap((w) => w.exercises).find((e) => e.liftId === liftId && e.notes?.trim())?.notes
    return from(this.workouts) ?? from(this.templates) ?? ''
  }

  async setLiftNote(liftId: string, note: string) {
    const trimmed = note.trim()
    if (trimmed === this.liftNote(liftId)) return
    await library.updateSettings({
      liftNotes: { ...library.settings.liftNotes, [liftId]: trimmed },
    })
  }

  private storage: Storage | undefined
  private saveTimer: ReturnType<typeof setTimeout> | undefined

  async init() {
    try {
      this.storage = await openStorage()
      const data = await this.storage.loadTraining()
      this.customLifts = data.lifts
      this.templates = data.templates
      this.workouts = data.workouts
      this.active = data.active
      await this.addStarterTemplates()
    } catch (error) {
      console.error(error)
      this.storage = undefined
    }
    this.ready = true

    // Persist the running workout whenever anything in it changes.
    $effect.root(() => {
      $effect(() => {
        const snapshot = this.active && $state.snapshot(this.active)
        clearTimeout(this.saveTimer)
        this.saveTimer = setTimeout(
          () => void this.storage?.putActiveWorkout(snapshot),
          SAVE_DELAY_MS,
        )
      })
    })
  }

  /** Re-reads exercises, templates and history, e.g. after a sync; the running workout stays. */
  async reload() {
    if (!this.storage) return
    const data = await this.storage.loadTraining()
    this.customLifts = data.lifts
    this.templates = data.templates
    this.workouts = data.workouts
  }

  /** Adds the starter templates once; skips names that already exist. */
  private async addStarterTemplates() {
    const flag = 'starter-templates-v1'
    if (!this.storage || (await this.storage.hasFlag(flag))) return
    const names = new Set(this.templates.map((t) => t.name.toLowerCase()))
    for (const template of starterTemplates()) {
      if (!names.has(template.name.toLowerCase())) await this.saveTemplate(template)
    }
    await this.storage.setFlag(flag)
  }

  template(id: string): Template | undefined {
    return this.templates.find((t) => t.id === id)
  }

  workout(id: string): Workout | undefined {
    return this.workouts.find((w) => w.id === id)
  }

  // ── Running workout ───────────────────────────────────────────────────────

  start(from?: Template | Workout, name = '') {
    const now = Date.now()
    if (!from) this.active = emptyWorkout(name, now)
    else if ('startedAt' in from) {
      // Repeat a past workout: plan it like a template, without linking one.
      const plan = workoutFromTemplate(templateFromWorkout(from), now)
      delete plan.templateId
      this.active = plan
    } else this.active = workoutFromTemplate(from, now)
  }

  /** The existing templates a workout was made of, in order. */
  partsOf(workout: Workout): Template[] {
    return workoutParts(workout)
      .map((id) => this.template(id))
      .filter((t): t is Template => t !== undefined)
  }

  /**
   * Adds another template's exercises to the running workout, e.g. core after
   * legs. A name that was not changed becomes the combination, "Legs + Core".
   */
  combine(template: Template, defaultName: string) {
    if (!this.active) return
    const before = this.partsOf(this.active)
    const autoName = [defaultName, before.map((t) => t.name).join(' + ')]
    const combined = combineTemplate($state.snapshot(this.active), template)
    if (!this.active.name.trim() || autoName.includes(this.active.name)) {
      combined.name = this.partsOf(combined)
        .map((t) => t.name)
        .join(' + ')
    }
    this.active = combined
  }

  /**
   * Saves the running workout to the history. `template` updates the templates
   * it was made of with its exercises and sets (each keeps its name), or
   * creates one when there is none.
   */
  async finish(options: { endedAt: number; template?: boolean }) {
    if (!this.active) return
    let done = finishWorkout($state.snapshot(this.active), options.endedAt)
    this.active = undefined
    if (done.exercises.length === 0) {
      await this.storage?.putActiveWorkout(undefined)
      return undefined
    }
    const parts = this.partsOf(done)
    if (options.template && parts.length === 0) {
      const template = templateFromWorkout(done)
      await this.saveTemplate(template)
      // Link the new template, so the next run of it shows up as such.
      done = { ...done, templateId: template.id }
    } else if (options.template) {
      for (const part of parts) {
        const planned = templateFromWorkout(done, part.id, part.id)
        if (!planned.exercises.length) continue
        // The template keeps its own name and notes, not those of the workout.
        await this.saveTemplate({
          id: part.id,
          name: part.name,
          ...(part.notes && { notes: part.notes }),
          exercises: planned.exercises,
        })
      }
    }
    this.workouts = [done, ...this.workouts].sort((a, b) => b.startedAt - a.startedAt)
    const saved = done
    await this.write(async (s) => {
      await s.put('workouts', saved)
      await s.putActiveWorkout(undefined)
    })
    return done
  }

  async discard() {
    this.active = undefined
    await this.storage?.putActiveWorkout(undefined)
  }

  // ── History, templates, exercises ────────────────────────────────────────

  async saveWorkout(workout: Workout) {
    this.workouts = mergeBy(this.workouts, [workout], (w) => w.id).sort(
      (a, b) => b.startedAt - a.startedAt,
    )
    await this.write((s) => s.put('workouts', workout))
  }

  async deleteWorkout(id: string) {
    this.workouts = this.workouts.filter((w) => w.id !== id)
    await this.write((s) => s.delete('workouts', id))
  }

  async saveTemplate(template: Template) {
    this.templates = mergeBy(this.templates, [template], (t) => t.id)
    const order = this.templates.map((t) => t.id)
    await this.write(async (s) => {
      await s.put('templates', template)
      await s.putTemplateOrder(order)
    })
  }

  /** Saves a copy of a template right after it, named `copyName`, and returns it. */
  async duplicateTemplate(id: string, copyName: string) {
    const index = this.templates.findIndex((t) => t.id === id)
    const source = this.templates[index]
    if (!source) return undefined
    const copy: Template = {
      ...structuredClone($state.snapshot(source)),
      id: uid(),
      name: freeName(
        copyName,
        this.templates.map((t) => t.name),
      ),
    }
    this.templates = this.templates.toSpliced(index + 1, 0, copy)
    const order = this.templates.map((t) => t.id)
    await this.write(async (s) => {
      await s.put('templates', copy)
      await s.putTemplateOrder(order)
    })
    return copy
  }

  async deleteTemplate(id: string) {
    this.templates = this.templates.filter((t) => t.id !== id)
    const order = this.templates.map((t) => t.id)
    await this.write(async (s) => {
      await s.delete('templates', id)
      await s.putTemplateOrder(order)
    })
  }

  async saveLift(lift: Lift) {
    const custom = { ...lift, custom: true }
    this.customLifts = mergeBy(this.customLifts, [custom], (l) => l.id)
    await this.write((s) => s.put('lifts', custom))
  }

  async deleteLift(id: string) {
    this.customLifts = this.customLifts.filter((l) => l.id !== id)
    await this.write((s) => s.delete('lifts', id))
  }

  /** How many workouts and templates use an exercise. */
  usage(liftId: string): number {
    const uses = (w: { exercises: { liftId: string }[] }) =>
      w.exercises.some((e) => e.liftId === liftId)
    return this.workouts.filter(uses).length + this.templates.filter(uses).length
  }

  // ── Backup ───────────────────────────────────────────────────────────────

  exportData(): TrainingData {
    return {
      lifts: $state.snapshot(this.customLifts),
      templates: $state.snapshot(this.templates),
      workouts: $state.snapshot(this.workouts),
    }
  }

  async importData(data: TrainingData, mode: ImportMode) {
    if (mode === 'replace') {
      this.customLifts = data.lifts
      this.templates = data.templates
      this.workouts = data.workouts
    } else {
      this.customLifts = mergeBy(this.customLifts, data.lifts, (l) => l.id)
      this.templates = mergeBy(this.templates, data.templates, (t) => t.id)
      this.workouts = mergeBy(this.workouts, data.workouts, (w) => w.id)
    }
    this.workouts = [...this.workouts].sort((a, b) => b.startedAt - a.startedAt)
    const all = this.exportData()
    await this.write((s) => s.replaceTraining(all))
  }

  /**
   * Takes over a Hevy CSV export: workouts into the history (again importing
   * updates them), unknown exercises as custom ones, and optionally templates
   * planned from the latest session of each workout name.
   */
  async importHevy(text: string, updateTemplates: boolean) {
    const known = [...catalogLifts('de'), ...catalogLifts('en'), ...this.customLifts]
    const result = parseHevy(text, known)
    const planned = updateTemplates
      ? templatesFromHistory(result.workouts, $state.snapshot(this.templates))
      : { templates: [], workouts: result.workouts }
    await this.importData(
      { lifts: result.lifts, templates: planned.templates, workouts: planned.workouts },
      'merge',
    )
    return {
      workouts: planned.workouts.length,
      templates: planned.templates.length,
      lifts: result.lifts.length,
    }
  }

  private async write(operation: (storage: Storage) => Promise<void>) {
    if (this.storage) await operation(this.storage)
  }
}

export const training = new Training()
