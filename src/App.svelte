<script lang="ts">
  import Menu from './components/Menu.svelte'
  import UpdateBanner from './components/UpdateBanner.svelte'
  import { i18n, t } from './lib/i18n/i18n.svelte'
  import { router } from './lib/router.svelte'
  import { habits } from './lib/stores/habits.svelte'
  import { library } from './lib/stores/library.svelte'
  import { training } from './lib/stores/training.svelte'
  import { useTheme } from './lib/theme'
  import DataView from './views/DataView.svelte'
  import ExerciseLibrary from './views/ExerciseLibrary.svelte'
  import HabitsView from './views/HabitsView.svelte'
  import HomeView from './views/HomeView.svelte'
  import PlayerView from './views/PlayerView.svelte'
  import RoutineEditor from './views/RoutineEditor.svelte'
  import LiftLibrary from './views/training/LiftLibrary.svelte'
  import LiftStats from './views/training/LiftStats.svelte'
  import TemplateEditor from './views/training/TemplateEditor.svelte'
  import TrainingHome from './views/training/TrainingHome.svelte'
  import WorkoutDetail from './views/training/WorkoutDetail.svelte'
  import WorkoutView from './views/training/WorkoutView.svelte'

  const route = $derived(router.route)

  $effect(() => useTheme(library.settings.theme))

  $effect(() => {
    // Until settings are loaded, the detected browser language applies.
    if (!library.ready) return
    i18n.locale = library.settings.language
    document.documentElement.lang = library.settings.language
  })
</script>

<svelte:boundary onerror={(error) => console.error(error)}>
  {#if !library.ready || !training.ready || !habits.ready}
    <div class="grid h-dvh place-items-center text-muted">{t('app.loading')}</div>
  {:else if route.name === 'play'}
    {@const routine = library.routine(route.routine)}
    {#if routine}
      <!-- Keyed by name: a sync that reloads the routines must not restart a running timer. -->
      {#key route.routine}
        <PlayerView {routine} />
      {/key}
    {:else}
      <HomeView />
    {/if}
  {:else if route.name === 'edit-routine'}
    {#key route.routine}
      <RoutineEditor original={route.routine ? library.routine(route.routine) : undefined} />
    {/key}
  {:else if route.name === 'exercises'}
    <ExerciseLibrary />
  {:else if route.name === 'data'}
    <DataView />
  {:else if route.name === 'workout' && training.active}
    {#key training.active.id}
      <WorkoutView />
    {/key}
  {:else if route.name === 'workout-detail' && training.workout(route.id)}
    {#key route.id}
      <WorkoutDetail workout={training.workout(route.id)!} />
    {/key}
  {:else if route.name === 'edit-template'}
    {#key route.id}
      <TemplateEditor original={route.id ? training.template(route.id) : undefined} />
    {/key}
  {:else if route.name === 'habits'}
    <HabitsView />
  {:else if route.name === 'lift-stats' && training.liftById.get(route.id)}
    {#key route.id}
      <LiftStats lift={training.liftById.get(route.id)!} />
    {/key}
  {:else if route.name === 'lifts' || route.name === 'lift-stats'}
    <LiftLibrary />
  {:else if route.name === 'training' || route.name === 'workout' || route.name === 'workout-detail'}
    <TrainingHome />
  {:else}
    <HomeView />
  {/if}

  <!-- A view that crashes shows this instead of leaving a dead screen behind. -->
  {#snippet failed(error, reset)}
    <div class="grid h-dvh place-items-center p-6 text-center">
      <div class="flex max-w-sm flex-col items-center gap-3">
        <p class="font-semibold">{t('app.error')}</p>
        <p class="text-sm wrap-break-word text-muted">
          {error instanceof Error ? error.message : String(error)}
        </p>
        <div class="flex flex-wrap justify-center gap-2">
          <button type="button" class="btn-primary" onclick={() => location.reload()}
            >{t('app.errorReload')}</button
          >
          <button
            type="button"
            class="btn-secondary"
            onclick={() => {
              router.go({ name: 'data' })
              reset()
            }}>{t('app.errorData')}</button
          >
        </div>
      </div>
    </div>
  {/snippet}
</svelte:boundary>

<Menu />
<UpdateBanner />
