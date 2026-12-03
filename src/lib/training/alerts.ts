import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Beeper } from '../audio/beeper'
import type { RestAlert } from './types'

/**
 * The running workout and the end of its rests.
 *
 * In the Android app the workout is one persistent notification of the app's
 * own plugin (WorkoutNotifier.java): during a rest it counts down, also on the
 * lock screen, with "+30 s" and "Skip"; at the end an exact alarm posts the
 * signal, so it arrives on time with the app closed or the screen off. Each
 * signal type has its own channel, as Android fixes sound and vibration per
 * channel. In the browser the page signals by itself and shows a notification
 * only when it is in the background.
 */

export const isNative = Capacitor.isNativePlatform()

/** Id of the end-of-rest notification of older versions (notification plugin). */
const OLD_REST_ID = 2
const VIBRATION = [250, 120, 250]

/** Android channels; ids are permanent, as a channel's sound cannot change later. */
const REST_CHANNEL: Record<RestAlert, string> = {
  silent: 'rest-silent',
  sound: 'rest-sound',
  vibrate: 'rest-vibrate',
  both: 'rest-both',
}

interface NativeState {
  /** 0 when no rest runs. */
  restEndsAt: number
  /** The rest was changed with the notification's buttons. */
  changed: boolean
  /** The app was opened from the notification. */
  tapped: boolean
}

interface WorkoutNotificationPlugin {
  update(options: {
    title: string
    body: string
    startedAt: number
    restEndsAt: number
    restChannel: string
    restTitle: string
    restBody: string
    restLabel: string
    addLabel: string
    skipLabel: string
    channelName: string
  }): Promise<void>
  clear(): Promise<void>
  state(): Promise<NativeState>
  addListener(event: 'rest' | 'tap', listener: () => void): Promise<PluginListenerHandle>
}

const Native = registerPlugin<WorkoutNotificationPlugin>('WorkoutNotification')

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

export type RestChannelNames = Record<RestAlert, string>

/**
 * Sets up the end-of-rest channels once and asks for permission the first
 * time. Resolves to whether notifications may be shown.
 */
function setupNative(names: RestChannelNames): Promise<boolean> {
  nativeSetup ??= (async () => {
    try {
      // Low importance stays quiet; the others pop up. Vibration only plays a
      // silent sound, as Android would otherwise use the default sound.
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.silent,
        name: names.silent,
        importance: 2,
        vibration: false,
        visibility: 1,
      })
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.sound,
        name: names.sound,
        importance: 4,
        sound: 'rest_chime.wav',
        vibration: false,
        visibility: 1,
      })
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.vibrate,
        name: names.vibrate,
        importance: 4,
        sound: 'rest_silent.wav',
        vibration: true,
        visibility: 1,
      })
      await LocalNotifications.createChannel({
        id: REST_CHANNEL.both,
        name: names.both,
        importance: 4,
        sound: 'rest_chime.wav',
        vibration: true,
        visibility: 1,
      })
      // An end-of-rest signal still planned by an older version.
      await LocalNotifications.cancel({ notifications: [{ id: OLD_REST_ID }] }).catch(() => {})
      return (await requestNotifications()) === 'granted'
    } catch (error) {
      console.error(error)
      return false
    }
  })()
  return nativeSetup
}

export interface WorkoutNotice {
  title: string
  body: string
  startedAt: number
  /** End of the running rest, if any. */
  restEndsAt?: number
  alert: RestAlert
  texts: {
    /** Name of the workout channel in the system settings. */
    channel: string
    rest: RestChannelNames
    /** "Rest", in front of the workout's name during a rest. */
    resting: string
    add: string
    skip: string
    restTitle: string
    restBody: string
  }
}

/** Android: shows, updates or (without a notice) removes the workout's notification. */
export async function showWorkoutNative(notice: WorkoutNotice | undefined) {
  if (!isNative) return
  if (!notice) {
    await Native.clear()
    return
  }
  if (!(await setupNative(notice.texts.rest))) return
  await Native.update({
    title: notice.title,
    body: notice.body,
    startedAt: notice.startedAt,
    restEndsAt: notice.restEndsAt ?? 0,
    restChannel: REST_CHANNEL[notice.alert],
    restTitle: notice.texts.restTitle,
    restBody: notice.texts.restBody,
    restLabel: notice.texts.resting,
    addLabel: notice.texts.add,
    skipLabel: notice.texts.skip,
    channelName: notice.texts.channel,
  })
}

/**
 * Android: what happened in the notification while the app was not looking.
 * Reading it hands a rest changed there back to the app.
 */
export async function nativeState(): Promise<NativeState | undefined> {
  if (!isNative) return undefined
  try {
    return await Native.state()
  } catch {
    return undefined
  }
}

/** Android: `onrest` after "+30 s" or "Skip" in the notification, `ontap` when it is tapped. */
export function listenNative(onrest: () => void, ontap: () => void) {
  if (!isNative) return
  void Native.addListener('rest', onrest)
  void Native.addListener('tap', ontap)
}

export interface RestNotice {
  endsAt: number
  alert: RestAlert
  title: string
  body: string
}

/** Browser: signals the end of the rest; replaces any earlier one. */
export function scheduleRestInBrowser(notice: RestNotice | undefined) {
  clearTimeout(restTimer)
  restTimer = undefined
  if (!notice) return
  const delay = notice.endsAt - Date.now()
  if (delay > 0) restTimer = setTimeout(() => void signalInBrowser(notice), delay)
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
