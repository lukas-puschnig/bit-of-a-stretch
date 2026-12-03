import { moveItem } from '../actions/sortable'
import { mergeBy } from '../model/backup'
import type { HabitData } from '../habits/data'
import { logicalToday, type DateKey } from '../habits/date'
import {
  GYM_BAG_ID,
  setActivities,
  setOff,
  toggleActivity,
  togglePacked,
  type Activity,
} from '../habits/gymbag'
import { setAll, toggleItem } from '../habits/schedule'
import { remindKey, remindKeyAt } from '../habits/todos'
import {
  DEFAULT_HABIT_SETTINGS,
  type DayLogs,
  type Habit,
  type HabitLog,
  type HabitSettings,
  type Todo,
} from '../habits/types'
import { openStorage, type Storage } from '../storage/db'
import { uid } from '../training/workout'

/**
 * Habits and todos, taken over from Takt. State lives in memory; every change
 * writes just the affected records to IndexedDB, so the sync can pick them up.
 */
class Habits {
  habits = $state<Habit[]>([])
  logs = $state<DayLogs>({})
  todos = $state<Todo[]>([])
  settings = $state<HabitSettings>({ ...DEFAULT_HABIT_SETTINGS })
  ready = $state(false)
  /** The logical today; follows the day boundary. */
  today = $state<DateKey>(logicalToday(new Date(), DEFAULT_HABIT_SETTINGS.dayStartHour))
  /** The day shown in the habits view. */
  selectedDay = $state<DateKey>(logicalToday(new Date(), DEFAULT_HABIT_SETTINGS.dayStartHour))

  readonly activeHabits = $derived(this.habits.filter((h) => !h.archived))

  private storage: Storage | undefined
  private listeners = new Set<() => void>()

  async init() {
    try {
      this.storage = await openStorage()
      this.apply(await this.storage.loadHabits())
    } catch (error) {
      console.error(error)
      this.storage = undefined
    }
    this.tick()
    setInterval(() => this.tick(), 60_000)
    document.addEventListener('visibilitychange', () => this.tick())
    this.ready = true
  }

  /** Re-reads everything from the database, e.g. after a sync wrote to it. */
  async reload() {
    if (!this.storage) return
    this.apply(await this.storage.loadHabits())
    this.notify()
  }

  private apply(data: HabitData & { settingsStored?: boolean }) {
    this.habits = data.habits
    this.logs = data.logs
    this.todos = data.todos
    this.settings = data.settingsStored === false ? { ...DEFAULT_HABIT_SETTINGS } : data.settings
  }

  private tick() {
    const next = logicalToday(new Date(), this.settings.dayStartHour)
    if (next === this.today) return
    // Whoever looks at "today" moves along into the new day.
    if (this.selectedDay === this.today) this.selectedDay = next
    this.today = next
    this.notify()
  }

  /** Logical day of a point in time, respecting the day boundary. */
  dayOf(time: number): DateKey {
    return logicalToday(new Date(time), this.settings.dayStartHour)
  }

  /** Called after every change and when the day changes, e.g. to plan reminders. */
  onChange(fn: () => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private notify() {
    for (const fn of this.listeners) fn()
  }

  private async write(operation: (storage: Storage) => Promise<void>) {
    this.notify()
    if (this.storage) await operation(this.storage)
  }

  private order() {
    return this.habits.map((h) => h.id)
  }

  // ── Checking off ─────────────────────────────────────────────────────────

  habit(id: string): Habit | undefined {
    return this.habits.find((h) => h.id === id)
  }

  logFor(habitId: string, day: DateKey): HabitLog | undefined {
    return this.logs[day]?.[habitId]
  }

  private writeLog(habitId: string, day: DateKey, log: HabitLog) {
    const dayLogs = { ...this.logs[day] }
    if (log.done.length) dayLogs[habitId] = log
    else delete dayLogs[habitId]
    this.logs[day] = dayLogs
    const snapshot = log.done.length ? { done: [...log.done], complete: log.complete } : undefined
    return this.write((s) => s.putHabitLog(day, habitId, snapshot))
  }

  toggle(habit: Habit, day: DateKey, itemId: string) {
    return this.writeLog(habit.id, day, toggleItem(habit, day, this.logFor(habit.id, day), itemId))
  }

  setDone(habit: Habit, day: DateKey, done: boolean) {
    return this.writeLog(habit.id, day, setAll(habit, day, done, this.logFor(habit.id, day)))
  }

  // ── Gym bag ──────────────────────────────────────────────────────────────

  toggleGymActivity(day: DateKey, activity: Activity) {
    return this.writeLog(GYM_BAG_ID, day, toggleActivity(this.logFor(GYM_BAG_ID, day), activity))
  }

  toggleGymItem(day: DateKey, itemId: string) {
    return this.writeLog(GYM_BAG_ID, day, togglePacked(this.logFor(GYM_BAG_ID, day), itemId))
  }

  setGymActivities(day: DateKey, activities: readonly Activity[]) {
    return this.writeLog(GYM_BAG_ID, day, setActivities(this.logFor(GYM_BAG_ID, day), activities))
  }

  setGymOff(day: DateKey, off: boolean) {
    return this.writeLog(GYM_BAG_ID, day, setOff(this.logFor(GYM_BAG_ID, day), off))
  }

  // ── Managing habits ──────────────────────────────────────────────────────

  saveHabit(habit: Habit) {
    const index = this.habits.findIndex((h) => h.id === habit.id)
    this.habits = index === -1 ? [...this.habits, habit] : this.habits.with(index, habit)
    const order = this.order()
    const snapshot = $state.snapshot(habit) as Habit
    return this.write((s) => s.putHabit(snapshot, order))
  }

  deleteHabit(id: string) {
    this.habits = this.habits.filter((h) => h.id !== id)
    const days: DateKey[] = []
    for (const [day, entries] of Object.entries(this.logs)) {
      if (!entries[id]) continue
      days.push(day)
      const rest = { ...entries }
      delete rest[id]
      this.logs[day] = rest
    }
    const order = this.order()
    return this.write((s) => s.deleteHabit(id, order, days))
  }

  moveHabit(from: number, to: number) {
    if (from === to || to < 0 || to >= this.habits.length) return
    this.habits = moveItem(this.habits, from, to)
    const order = this.order()
    return this.write((s) => s.putHabitOrder(order))
  }

  // ── Todos ────────────────────────────────────────────────────────────────

  /** New todo; with `time` ("HH:MM") it gets a reminder on its day (or today). */
  addTodo(title: string, day: DateKey | null, time?: string) {
    const todo: Todo = {
      id: uid(),
      title,
      createdOn: this.today,
      ...(day ? { day } : {}),
      ...(time ? { remindAt: remindKey(day ?? this.today, time) } : {}),
    }
    return this.saveTodo(todo)
  }

  saveTodo(todo: Todo) {
    const index = this.todos.findIndex((t) => t.id === todo.id)
    this.todos = index === -1 ? [...this.todos, todo] : this.todos.with(index, todo)
    const snapshot = $state.snapshot(todo) as Todo
    return this.write((s) => s.putTodo(snapshot))
  }

  /** Moves the reminder to `minutes` from now. */
  snoozeTodo(id: string, minutes: number) {
    const todo = this.todos.find((t) => t.id === id)
    if (!todo || todo.doneOn) return
    return this.saveTodo({ ...todo, remindAt: remindKeyAt(Date.now() + minutes * 60_000) })
  }

  /** Toggles done; done on the shown day, but never in the future. */
  toggleTodo(id: string, day: DateKey = this.today) {
    const todo = this.todos.find((t) => t.id === id)
    if (!todo) return
    if (!todo.doneOn) return this.saveTodo({ ...todo, doneOn: day > this.today ? this.today : day })
    const open = { ...todo }
    delete open.doneOn
    return this.saveTodo(open)
  }

  deleteTodo(id: string) {
    this.todos = this.todos.filter((t) => t.id !== id)
    return this.write((s) => s.deleteTodo(id))
  }

  // ── Settings and data ────────────────────────────────────────────────────

  updateSettings(patch: Partial<HabitSettings>) {
    this.settings = { ...this.settings, ...patch }
    const settings = $state.snapshot(this.settings)
    this.tick()
    return this.write((s) => s.putHabitSettings(settings))
  }

  exportData(): HabitData {
    return $state.snapshot({
      habits: this.habits,
      logs: this.logs,
      todos: this.todos,
      settings: this.settings,
    })
  }

  /** Replaces everything (or merges by id), e.g. from a backup or a Takt export. */
  async importData(data: HabitData, mode: 'replace' | 'merge' = 'replace') {
    if (mode === 'merge') {
      const logs = structuredClone($state.snapshot(this.logs))
      for (const [day, entries] of Object.entries(data.logs))
        logs[day] = { ...logs[day], ...entries }
      data = {
        habits: mergeBy($state.snapshot(this.habits), data.habits, (h) => h.id),
        todos: mergeBy($state.snapshot(this.todos), data.todos, (t) => t.id),
        logs,
        settings: $state.snapshot(this.settings),
      }
    }
    this.apply(data)
    this.tick()
    const all = this.exportData()
    await this.write((s) => s.replaceHabits(all))
  }
}

export const habits = new Habits()
