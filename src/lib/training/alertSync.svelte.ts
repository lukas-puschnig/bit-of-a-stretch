import { t } from '../i18n/i18n.svelte'
import { router } from '../router.svelte'
import { library } from '../stores/library.svelte'
import { training } from '../stores/training.svelte'
import { cancelRest, scheduleRest, showWorkout, type Notifier } from './alerts'

const notifier = (): Notifier => ({
  names: {
    workout: t('notify.channel.workout'),
    rest: {
      silent: t('notify.channel.restSilent'),
      sound: t('notify.channel.restSound'),
      vibrate: t('notify.channel.restVibrate'),
      both: t('notify.channel.restBoth'),
    },
  },
  onTap: () => {
    if (training.active) router.go({ name: 'workout' })
  },
})

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString(library.settings.language, { hour: '2-digit', minute: '2-digit' })

/** Keeps notifications in step with the running workout and its rest timer. */
export function startAlertSync() {
  $effect.root(() => {
    // The rest signal follows the end of the rest and the chosen signal type.
    $effect(() => {
      const endsAt = training.active?.restEndsAt
      const alert = library.settings.restAlert
      if (!endsAt || endsAt <= Date.now()) {
        void cancelRest()
        return
      }
      const name = training.active?.name ?? ''
      void scheduleRest(
        { endsAt, alert, title: t('notify.restTitle'), body: t('notify.restBody', { name }) },
        notifier(),
      )
    })

    // The running workout: name, start and number of checked sets.
    $effect(() => {
      const workout = training.active
      if (!workout) {
        void showWorkout(undefined, notifier())
        return
      }
      const sets = workout.exercises.flatMap((e) => e.sets).filter((s) => s.done).length
      void showWorkout(
        {
          title: workout.name || t('training.title'),
          body: t('notify.workoutBody', { time: clock(workout.startedAt), sets }),
        },
        notifier(),
      )
    })
  })
}
