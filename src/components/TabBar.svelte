<script lang="ts">
  import { onDestroy } from 'svelte'
  import { t } from '../lib/i18n/i18n.svelte'
  import { href, router, type Route } from '../lib/router.svelte'
  import { training } from '../lib/stores/training.svelte'
  import { formatSeconds } from '../lib/training/workout'
  import Icon, { type IconName } from './Icon.svelte'

  const tabs: {
    route: Route
    label: 'tabs.habits' | 'tabs.stretching' | 'tabs.training'
    icon: IconName
  }[] = [
    { route: { name: 'habits' }, label: 'tabs.habits', icon: 'listChecks' },
    { route: { name: 'home' }, label: 'tabs.stretching', icon: 'stretch' },
    { route: { name: 'training' }, label: 'tabs.training', icon: 'dumbbell' },
  ]

  const section = $derived(
    ['training', 'workout-detail', 'edit-template', 'lifts'].includes(router.route.name)
      ? 'training'
      : router.route.name === 'habits'
        ? 'habits'
        : 'home',
  )

  let now = $state(Date.now())
  const ticker = setInterval(() => (now = Date.now()), 1000)
  onDestroy(() => clearInterval(ticker))
</script>

<div
  class="fixed inset-x-0 bottom-0 z-20 border-t border-line/60 bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg"
>
  {#if training.active}
    <a
      href={href({ name: 'workout' })}
      class="mx-auto flex max-w-3xl items-center gap-3 border-b border-line/60 px-4 py-2.5"
    >
      <span class="relative grid size-2.5 place-items-center">
        <span class="absolute size-2.5 animate-ping rounded-full bg-success/60"></span>
        <span class="size-2 rounded-full bg-success"></span>
      </span>
      <span class="min-w-0 flex-1 truncate text-sm">
        <span class="font-semibold">{training.active.name || t('training.active')}</span>
        <span class="text-muted tabular-nums">
          · {formatSeconds((now - training.active.startedAt) / 1000)}</span
        >
      </span>
      <span class="text-sm font-medium text-success">{t('training.resume')}</span>
      <Icon name="chevron" class="size-4 text-success" />
    </a>
  {/if}
  <nav class="mx-auto grid max-w-md grid-cols-3" aria-label={t('tabs.label')}>
    {#each tabs as tab (tab.label)}
      {@const current = section === tab.route.name}
      <a
        href={href(tab.route)}
        class={[
          'flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors',
          current ? 'text-fg' : 'text-muted hover:text-fg',
        ]}
        aria-current={current ? 'page' : undefined}
      >
        <span
          class={[
            'grid h-7 w-14 place-items-center rounded-full transition-colors',
            current && 'bg-tint/10',
          ]}
        >
          <Icon name={tab.icon} class="size-5" />
        </span>
        {t(tab.label)}
      </a>
    {/each}
  </nav>
</div>
