/**
 * Habit reminders as Android system notifications (Capacitor). In the
 * browser everything here does nothing. Taken over from Takt without the
 * focus timer.
 */
import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import { GROUP_PREFIX, TODO_ID_MIN, type PlannedReminder } from './reminders'

export const isNative = Capacitor.isNativePlatform()

/**
 * The Android shell's own plugin (NotificationCleanup.java): keeps only the
 * newest notification per group, so repeated reminders replace each other.
 */
interface CleanupPlugin {
  plan(options: { key: string; at: number[] }): Promise<void>
  cleanup(): Promise<void>
}
const Cleanup = registerPlugin<CleanupPlugin>('HabitCleanup')

/** Older APKs lack the plugin; then repeated reminders stack. */
async function planCleanup(key: string, at: number[]) {
  try {
    await Cleanup.plan({ key, at })
    await Cleanup.cleanup()
  } catch {
    /* plugin missing */
  }
}

export const REMINDER_CHANNEL = 'habit-reminders'

/**
 * Notification ids: 1–99 belong to the workout (see training/alerts.ts),
 * 100–999 to the daily summary, from 1000 on to tasks and habits.
 */
export const HABIT_ID_MIN = 100

/** Extra data of a notification, so actions know what it is about. */
export interface NotificationExtra {
  todoId?: string
  routineId?: string
  subtaskId?: string
  day?: string
  url?: string
}

/** actionId: 'done' | 'snooze' or 'tap' (the notification itself). */
export interface NotificationAction {
  actionId: string
  extra: NotificationExtra
}

export interface ReminderTexts {
  channel: string
  channelHint: string
  done: string
  snooze: string
}

export async function setupNative(texts: ReminderTexts, onAction: (a: NotificationAction) => void) {
  if (!isNative) return
  await LocalNotifications.createChannel({
    id: REMINDER_CHANNEL,
    name: texts.channel,
    description: texts.channelHint,
    importance: 4,
    vibration: true,
    visibility: 1,
  })
  await LocalNotifications.registerActionTypes({
    types: [
      {
        id: 'todo',
        actions: [
          { id: 'done', title: texts.done },
          { id: 'snooze', title: texts.snooze },
        ],
      },
      { id: 'routine', actions: [{ id: 'done', title: texts.done }] },
    ],
  })
  await LocalNotifications.addListener(
    'localNotificationActionPerformed',
    ({ actionId, notification }) => {
      // The workout's notifications have their own handler.
      if (notification.id < HABIT_ID_MIN) return
      onAction({ actionId, extra: (notification.extra ?? {}) as NotificationExtra })
    },
  )
}

export interface PermissionState {
  notifications: boolean
  exact: boolean
}

export async function checkPermissions(): Promise<PermissionState> {
  if (!isNative) return { notifications: false, exact: false }
  const [p, e] = await Promise.all([
    LocalNotifications.checkPermissions(),
    LocalNotifications.checkExactNotificationSetting().catch(() => ({ exact_alarm: 'granted' })),
  ])
  return { notifications: p.display === 'granted', exact: e.exact_alarm === 'granted' }
}

export async function requestPermissions(): Promise<PermissionState> {
  if (!isNative) return { notifications: false, exact: false }
  const p = await LocalNotifications.requestPermissions()
  return { ...(await checkPermissions()), notifications: p.display === 'granted' }
}

/** Opens the system setting "Alarms & reminders" (needed when exact = false). */
export async function openExactAlarmSettings() {
  if (isNative) await LocalNotifications.changeExactNotificationSetting()
}

/**
 * Replaces all planned reminders with `plan`. Reminders already shown go away
 * once `stillDue` no longer reports them as due.
 * Careful: scheduling an id that is currently shown removes that notification,
 * so ids that are on screen are never reused (see reminders.ts).
 */
export async function syncReminders(
  plan: PlannedReminder[],
  sticky: boolean,
  stillDue: (extra: NotificationExtra) => boolean,
) {
  if (!isNative) return
  const { notifications: pending } = await LocalNotifications.getPending()
  const stale = pending.filter((n) => n.id >= HABIT_ID_MIN)
  if (stale.length)
    await LocalNotifications.cancel({ notifications: stale.map((n) => ({ id: n.id })) })

  const { notifications: delivered } = await LocalNotifications.getDeliveredNotifications()
  // Daily summaries (100–999) stay; the rest only while still due.
  const gone = delivered.filter(
    (n) => n.id >= TODO_ID_MIN && !stillDue((n.extra ?? {}) as NotificationExtra),
  )
  if (gone.length) await LocalNotifications.removeDeliveredNotifications({ notifications: gone })

  const shown = new Set(delivered.filter((n) => !gone.includes(n)).map((n) => n.id))
  const fresh = plan.filter((r) => !shown.has(r.id))
  await planCleanup(
    'reminders',
    fresh.filter((r) => r.group).map((r) => r.at),
  )
  if (!fresh.length) return
  await LocalNotifications.schedule({
    notifications: fresh.map((r): LocalNotificationSchema => {
      const base = {
        id: r.id,
        title: r.title,
        body: r.body,
        channelId: REMINDER_CHANNEL,
        schedule: { at: new Date(r.at), allowWhileIdle: true },
      }
      if (r.kind === 'todo') {
        return {
          ...base,
          actionTypeId: 'todo',
          extra: { todoId: r.todoId },
          // "Stays until done": cannot be swiped away, goes with "Done".
          ongoing: sticky,
          autoCancel: !sticky,
        }
      }
      if (r.kind === 'routine') {
        return {
          ...base,
          actionTypeId: 'routine',
          group: r.group,
          extra: { routineId: r.routineId, subtaskId: r.subtaskId, day: r.day },
          autoCancel: true,
        }
      }
      return { ...base, group: r.group, extra: { url: '#/habits' }, autoCancel: true }
    }),
  })
}

export async function removeDelivered(ids: number[]) {
  if (!isNative || !ids.length) return
  const { notifications } = await LocalNotifications.getDeliveredNotifications()
  const hit = notifications.filter((n) => ids.includes(n.id))
  if (hit.length) await LocalNotifications.removeDeliveredNotifications({ notifications: hit })
}

/** A test notification on the reminder channel, without touching the plan. */
export async function testNotification(title: string, body: string, delayMs: number) {
  if (!isNative) return
  await LocalNotifications.schedule({
    notifications: [
      {
        // Outside the reminder range, so planning reminders does not cancel it.
        id: 98,
        title,
        body,
        channelId: REMINDER_CHANNEL,
        schedule: { at: new Date(Date.now() + delayMs), allowWhileIdle: true },
        autoCancel: true,
      },
    ],
  })
}

export { GROUP_PREFIX }
