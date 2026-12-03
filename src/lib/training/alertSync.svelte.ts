import { App } from '@capacitor/app'
import { t } from '../i18n/i18n.svelte'
import { router } from '../router.svelte'
import { library } from '../stores/library.svelte'
import { training } from '../stores/training.svelte'
import {
  isNative,
  listenNative,
  nativeState,
  scheduleRestInBrowser,
  showWorkoutNative,
  type WorkoutNotice,
} from './alerts'
import type { Workout } from './types'

/** The next exercise with an open set, and that set's number. */
function upNext(workout: Workout) {
  for (const exercise of workout.exercises) {
    const index = exercise.sets.findIndex((s) => !s.done)
    if (index >= 0) {
      return { name: training.liftById.get(exercise.liftId)?.name ?? '', set: index + 1 }
    }
  }
  return undefined
}

function notice(workout: Workout): WorkoutNotice {
  const done = workout.exercises.flatMap((e) => e.sets).filter((s) => s.done).length
  const next = upNext(workout)
  const name = workout.name || t('training.title')
  return {
    title: name,
    body: [
      t('notify.sets', { sets: done }),
      next ? t('notify.next', { name: next.name }) : t('notify.allDone'),
    ].join(' · '),
    startedAt: workout.startedAt,
    restEndsAt: workout.restEndsAt,
    alert: library.settings.restAlert,
    texts: {
      channel: t('notify.channel.workout'),
      rest: {
        silent: t('notify.channel.restSilent'),
        sound: t('notify.channel.restSound'),
        vibrate: t('notify.channel.restVibrate'),
        both: t('notify.channel.restBoth'),
      },
      resting: t('notify.resting'),
      add: t('notify.add'),
      skip: t('notify.skip'),
      restTitle: t('notify.restTitle'),
      restBody: next
        ? t('notify.restNext', { name: next.name, set: next.set })
        : t('notify.restBody', { name }),
    },
  }
}

/**
 * Android: takes over what was done in the notification while the app was
 * away (a rest changed with its buttons, or a tap that opened the app).
 */
async function pull() {
  const state = await nativeState()
  const workout = training.active
  if (!state || !workout) return
  if (state.changed) {
    if (state.restEndsAt > 0) {
      workout.restEndsAt = state.restEndsAt
      // The countdown in the app measures from the start of the rest.
      workout.lapStartedAt ??= Date.now()
    } else delete workout.restEndsAt
  }
  if (state.tapped) router.go({ name: 'workout' })
}

/** Keeps the notifications in step with the running workout and its rest. */
export function startAlertSync() {
  if (isNative) startNative()
  else startBrowser()
}

function startNative() {
  let pulled: Promise<void> | undefined
  listenNative(
    () => void pull(),
    () => {
      if (training.active) router.go({ name: 'workout' })
    },
  )
  void App.addListener('resume', () => void pull())

  $effect.root(() => {
    $effect(() => {
      if (!training.ready) return
      // Changes made in the notification before the app started come first.
      pulled ??= pull()
      const workout = training.active
      const next = workout && notice(workout)
      void pulled.then(() => showWorkoutNative(next)).catch(console.error)
    })
  })
}

function startBrowser() {
  $effect.root(() => {
    $effect(() => {
      const workout = training.active
      const endsAt = workout?.restEndsAt
      if (!workout || !endsAt || endsAt <= Date.now()) {
        scheduleRestInBrowser(undefined)
        return
      }
      const { alert, texts } = notice(workout)
      scheduleRestInBrowser({ endsAt, alert, title: texts.restTitle, body: texts.restBody })
    })
  })
}
