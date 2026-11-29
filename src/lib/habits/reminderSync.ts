import { i18n, t } from '../i18n/i18n.svelte'
import { router } from '../router.svelte'
import { habits } from '../stores/habits.svelte'
import {
  isNative,
  removeDelivered,
  requestPermissions,
  setupNative,
  syncReminders,
  type NotificationAction,
  type NotificationExtra,
} from './native'
import { planReminders, todoNotificationId } from './reminders'
import { remindTime } from './todos'

/** Set once the app asked for notification permission on first start. */
const SETUP_KEY = 'habits:native-setup'

function handleAction({ actionId, extra }: NotificationAction) {
  if (extra.todoId) {
    const todo = habits.todos.find((t) => t.id === extra.todoId)
    if (actionId === 'done') {
      if (todo && !todo.doneOn) void habits.toggleTodo(todo.id)
      void removeDelivered([todoNotificationId(extra.todoId)])
      return
    }
    if (actionId === 'snooze') {
      void habits.snoozeTodo(extra.todoId, 60)
      void removeDelivered([todoNotificationId(extra.todoId)])
      return
    }
  }

  if (extra.routineId && extra.day && actionId === 'done') {
    const habit = habits.habit(extra.routineId)
    if (habit) {
      const log = habits.logFor(habit.id, extra.day)
      if (extra.subtaskId) {
        if (!log?.done.includes(extra.subtaskId))
          void habits.toggle(habit, extra.day, extra.subtaskId)
      } else if (!log?.complete) {
        void habits.setDone(habit, extra.day, true)
      }
      // The following sync clears reminders that are no longer due.
      return
    }
  }

  // Tapping the notification itself opens the habits on its day.
  habits.selectedDay = extra.day ?? habits.today
  router.go({ name: 'habits' })
}

/** Is what the notification reminds of still open? */
function stillDue(extra: NotificationExtra): boolean {
  if (extra.todoId) {
    const todo = habits.todos.find((x) => x.id === extra.todoId)
    return !!todo && !todo.doneOn && !!todo.remindAt && remindTime(todo.remindAt) <= Date.now()
  }
  if (extra.routineId && extra.day) {
    const habit = habits.habit(extra.routineId)
    const log = habits.logFor(extra.routineId, extra.day)
    if (!habit || log?.complete) return false
    return !extra.subtaskId || !log?.done.includes(extra.subtaskId)
  }
  return false
}

let timer: ReturnType<typeof setTimeout> | undefined

/** Plans all reminders anew, shortly after the last change. */
export function scheduleReminderSync() {
  if (!isNative) return
  clearTimeout(timer)
  timer = setTimeout(() => {
    const s = habits.settings
    const plan = planReminders(Date.now(), habits.todos, habits.habits, habits.logs, {
      dailyReminder: s.dailyReminder,
      summaryRoutines: s.summaryRoutines,
      dayStartHour: s.dayStartHour,
      locale: i18n.locale,
    })
    void syncReminders(plan, s.stickyReminders, stillDue).catch((e: unknown) =>
      console.error('Could not plan reminders', e),
    )
  }, 400)
}

/** Sets up the Android reminders once habits are loaded. */
export async function startHabitReminders() {
  if (!isNative) return
  await setupNative(
    {
      channel: t('habits.channel.reminders'),
      channelHint: t('habits.channel.remindersHint'),
      done: t('habits.action.done'),
      snooze: t('habits.action.snooze'),
    },
    handleAction,
  )
  // First start in the app: ask for permission and turn on the daily summary.
  if (!localStorage.getItem(SETUP_KEY)) {
    const perm = await requestPermissions()
    if (perm.notifications && !habits.settings.dailyReminder) {
      await habits.updateSettings({ dailyReminder: '18:00' })
    }
    localStorage.setItem(SETUP_KEY, '1')
  }
  habits.onChange(scheduleReminderSync)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleReminderSync()
  })
  scheduleReminderSync()
}
