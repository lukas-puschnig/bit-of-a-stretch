import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Beeper } from '../audio/beeper'
import type { RestAlert } from './types'

/**
 * End-of-rest signals and the running-workout notification.
 *
 * In the Android app both are system notifications: the rest one is scheduled
 * with an exact alarm, so it arrives on time even with the app closed or the
 * screen off. Each signal type has its own channel, as Android fixes sound
 * and vibration per channel. In the browser the page signals by itself and
 * shows a notification only when it is in the background.
 */

export const isNative = Capacitor.isNativePlatform()

const WORKOUT_ID = 1
const REST_ID = 2
const VIBRATION = [250, 120, 250]

/** Android channels; ids are permanent, as a channel's sound cannot change later. */
const REST_CHANNEL: Record<RestAlert, string> = {
  silent: 'rest-silent',
  sound: 'rest-sound',
  vibrate: 'rest-vibrate',
  both: 'rest-both',
}

export interface ChannelNames {
  workout: string
  rest: Record<RestAlert, string>
}

const beeper = new Beeper()
let restTimer: ReturnType<typeof setTimeout> | undefined
let nativeSetup: Promise<boolean> | undefined

/** Call from a tap, so the browser allows the rest sound later. */
export function unlockSound() {
  if (!isNative) beeper.unlock()
}

export type Permission = 'granted' | 'denied' | 'default' | 'unsupported'

export async function notificationPermission(): Promise<Permission> {
  if (isNative) {
    const { display } = await LocalNotifications.checkPermissions()
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'default'
  }
  return 'Notification' in window ? Notification.permission : 'unsupported'
}

export async function requestNotifications(): Promise<Permission> {
  if (isNative) {
    const { display } = await LocalNotifications.requestPermissions()
    return display === 'granted' ? 'granted' : 'denied'
  }
  if (!('Notification' in window)) return 'unsupported'
  return Notification.requestPermission()
}

/**
 * Sets up the Android channels and the tap handler once; asks for permission
 * the first time. Resolves to whether notifications may be shown.
 */
function setupNative(names: ChannelNames, onTap: () => void): Promise<boolean> {
  nativeSetup ??= (async () => {
    try {
      // Habit reminders share the plugin; they have their own handler.
      await LocalNotifications.addListener(
        'localNotificationActionPerformed',
        ({ notification }) => {
          if (notification.id === WORKOUT_ID || notification.id === REST_ID) onTap()
        },
      )
      await LocalNotifications.createChannel({
        id: 'workout',
        name: names.workout,
        importance: 2,
        vibration: false,
      })
      // Low importance stays quiet; the others pop up. Vibration only plays a
      // silent sound, as Android would otherwise use the default sound.
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.silent,
        name: names.rest.silent,
        importance: 2,
        vibration: false,
      })
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.sound,
        name: names.rest.sound,
        importance: 4,
        sound: 'rest_chime.wav',
        vibration: false,
      })
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.vibrate,
        name: names.rest.vibrate,
        importance: 4,
        sound: 'rest_silent.wav',
        vibration: true,
      })
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.both,
        name: names.rest.both,
        importance: 4,
        sound: 'rest_chime.wav',
        vibration: true,
      })
      return (await requestNotifications()) === 'granted'
    } catch (error) {
      console.error(error)
      return false
    }
  })()
  return nativeSetup
}

export interface RestNotice {
  endsAt: number
  alert: RestAlert
  title: string
  body: string
}

export interface Notifier {
  names: ChannelNames
  onTap: () => void
}

/** Schedules the end-of-rest signal; replaces any earlier one. */
export async function scheduleRest(notice: RestNotice, notifier: Notifier) {
  await cancelRest()
  const delay = notice.endsAt - Date.now()
  if (delay <= 0) return

  if (isNative) {
    if (!(await setupNative(notifier.names, notifier.onTap))) return
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_ID,
          title: notice.title,
          body: notice.body,
          channelId: REST_CHANNEL[notice.alert],
          schedule: { at: new Date(notice.endsAt), allowWhileIdle: true },
          autoCancel: true,
          extra: { route: 'workout' },
        },
      ],
    })
    return
  }

  restTimer = setTimeout(() => void signalInBrowser(notice), delay)
}

export async function cancelRest() {
  clearTimeout(restTimer)
  restTimer = undefined
  if (isNative && nativeSetup) {
    await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] })
    await LocalNotifications.removeDeliveredNotifications({
      notifications: [{ id: REST_ID, title: '', body: '' }],
    })
  }
}

async function signalInBrowser({ alert, title, body }: RestNotice) {
  if (alert === 'sound' || alert === 'both') beeper.chime()
  if ((alert === 'vibrate' || alert === 'both') && 'vibrate' in navigator) {
    navigator.vibrate(VIBRATION)
  }
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') {
    return
  }
  const registration = await navigator.serviceWorker?.getRegistration()
  const options: NotificationOptions & { vibrate?: number[] } = {
    body,
    tag: 'rest',
    icon: 'pwa-192.png',
    silent: alert === 'silent',
    data: { url: '#/workout' },
    ...((alert === 'vibrate' || alert === 'both') && { vibrate: VIBRATION }),
  }
  if (registration) await registration.showNotification(title, options)
  else new Notification(title, options)
}

export interface WorkoutNotice {
  title: string
  body: string
}

/** Android: a quiet, persistent notification while a workout runs; tapping it opens the workout. */
export async function showWorkout(notice: WorkoutNotice | undefined, notifier: Notifier) {
  if (!isNative) return
  if (!notice) {
    if (!nativeSetup) return
    await LocalNotifications.cancel({ notifications: [{ id: WORKOUT_ID }] })
    await LocalNotifications.removeDeliveredNotifications({
      notifications: [{ id: WORKOUT_ID, title: '', body: '' }],
    })
    return
  }
  if (!(await setupNative(notifier.names, notifier.onTap))) return
  await LocalNotifications.schedule({
    notifications: [
      {
        id: WORKOUT_ID,
        title: notice.title,
        body: notice.body,
        channelId: 'workout',
        ongoing: true,
        autoCancel: false,
        isExactNotification: false,
        extra: { route: 'workout' },
      },
    ],
  })
}
