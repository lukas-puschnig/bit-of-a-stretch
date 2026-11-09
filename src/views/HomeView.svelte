<script lang="ts">
  import Icon, { type IconName } from '../components/Icon.svelte'
  import PageLayout from '../components/PageLayout.svelte'
  import type { MessageKey } from '../lib/i18n/messages'
  import { t, tc } from '../lib/i18n/i18n.svelte'
  import { buildPlan } from '../lib/model/plan'
  import { PHASE_COLOR } from '../lib/model/phaseStyle'
  import type { Plan } from '../lib/model/types'
  import { href, type Route } from '../lib/router.svelte'
  import { library } from '../lib/stores/library.svelte'
  import { lastRoutine } from '../lib/stores/recent'
  import { formatClock } from '../lib/util/format'

  const summaries = $derived(
    library.routines.map((routine) => ({
      routine,
      plan: buildPlan(routine, library.exerciseById, library.settings.defaultSwitchTime),
    })),
  )

  const last = lastRoutine()
  const featured = $derived(
    summaries.find((s) => s.routine.name === last) ?? summaries.find((s) => s.plan.entries.length),
  )
  const featuredIsLast = $derived(featured?.routine.name === last)

  const hour = new Date().getHours()
  const greeting: MessageKey =
    hour < 11 ? 'home.greetingMorning' : hour < 18 ? 'home.greetingDay' : 'home.greetingEvening'

  const more: { route: Route; icon: IconName; label: MessageKey; hint: string }[] = $derived([
    {
      route: { name: 'exercises' },
      icon: 'dumbbell',
      label: 'nav.exercises',
      hint: t('home.libraryHint', { count: library.exercises.length }),
    },
    { route: { name: 'data' }, icon: 'database', label: 'nav.data', hint: t('home.dataHint') },
  ])
</script>

<!-- Proportional strip of the routine's phases, a fingerprint of its rhythm. -->
{#snippet phaseStrip(plan: Plan, height = 'h-1.5')}
  <div
    class="flex {height} w-full gap-px overflow-hidden rounded-full bg-tint/5"
    aria-hidden="true"
  >
    {#each plan.phases as phase (phase.start)}
      <div
        style="flex: {phase.duration} 0 0; background: {PHASE_COLOR[phase.kind]}"
        class={phase.kind === 'work' ? 'opacity-90' : 'opacity-50'}
      ></div>
    {/each}
  </div>
{/snippet}

<PageLayout title="Bit of a Stretch" tabs brand>
  <header class="mb-6">
    <p class="text-sm font-medium text-muted">{t(greeting)}</p>
    <h2 class="text-2xl leading-tight font-bold text-balance sm:text-3xl">{t('home.subtitle')}</h2>
  </header>

  {#if featured}
    {@const { routine, plan } = featured}
    <a
      class="group relative mb-8 block overflow-hidden rounded-3xl border border-line/60 bg-surface p-5 transition-colors hover:border-accent/60 sm:p-6"
      href={href({ name: 'play', routine: routine.name })}
    >
      <div
        class="pointer-events-none absolute inset-0 opacity-90"
        style="background: radial-gradient(90% 120% at 100% 0%, color-mix(in oklab, var(--color-phase-work) 22%, transparent), transparent 60%), radial-gradient(80% 100% at 0% 100%, color-mix(in oklab, var(--color-phase-prep) 18%, transparent), transparent 60%)"
        aria-hidden="true"
      ></div>
      <div class="relative flex items-end gap-4">
        <div class="min-w-0 flex-1">
          <p class="text-xs font-medium tracking-wide text-muted uppercase">
            {featuredIsLast ? t('home.lastPlayed') : t('home.suggested')}
          </p>
          <h3 class="mt-1 text-2xl font-bold text-balance">{routine.name}</h3>
          {#if routine.description}
            <p class="mt-1 line-clamp-2 text-sm text-muted">{routine.description}</p>
          {/if}
          <p class="mt-3 flex items-center gap-1.5 text-sm text-muted tabular-nums">
            <Icon name="clock" class="size-4" />
            {formatClock(plan.totalDuration)} min · {tc('count.exercises', plan.entries.length)}
          </p>
        </div>
        <span
          class="grid size-16 shrink-0 place-items-center rounded-full bg-phase-work text-white shadow-lg shadow-phase-work/30 transition-transform group-hover:scale-105"
        >
          <Icon name="play" filled class="ml-1 size-7" />
        </span>
      </div>
      <div class="relative mt-5">{@render phaseStrip(plan, 'h-2')}</div>
    </a>
  {/if}

  <section class="mb-8">
    <div class="mb-3 flex items-center justify-between">
      <h3 class="text-xs font-medium tracking-wide text-muted uppercase">{t('home.routines')}</h3>
      <a class="btn-secondary px-3 py-1.5" href={href({ name: 'edit-routine' })}>
        <Icon name="plus" class="size-4" />
        {t('common.new')}
      </a>
    </div>

    {#if summaries.length === 0}
      <div class="card p-8 text-center text-muted">
        <p>{t('home.empty')}</p>
        <a class="mt-4 btn-primary" href={href({ name: 'edit-routine' })}>{t('home.createFirst')}</a
        >
      </div>
    {:else}
      <ul class="grid gap-2 sm:grid-cols-2">
        {#each summaries as { routine, plan } (routine.name)}
          <li class="flex flex-col gap-3 card p-3">
            <div class="flex items-center gap-3">
              <a
                class="grid size-11 shrink-0 place-items-center rounded-full bg-phase-work/15 text-phase-work transition-colors hover:bg-phase-work hover:text-white"
                href={href({ name: 'play', routine: routine.name })}
                aria-label="{t('common.start')}: {routine.name}"
              >
                <Icon name="play" filled class="ml-0.5 size-5" />
              </a>
              <a class="min-w-0 flex-1" href={href({ name: 'play', routine: routine.name })}>
                <span class="block truncate font-semibold">{routine.name}</span>
                <span class="block text-xs text-muted tabular-nums">
                  {formatClock(plan.totalDuration)} min · {tc(
                    'count.exercises',
                    plan.entries.length,
                  )}
                </span>
              </a>
              <a
                class="icon-btn size-10 text-muted"
                href={href({ name: 'edit-routine', routine: routine.name })}
                aria-label={t('common.edit', { name: routine.name })}
              >
                <Icon name="edit" class="size-4" />
              </a>
            </div>
            {@render phaseStrip(plan)}
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section>
    <h3 class="mb-3 text-xs font-medium tracking-wide text-muted uppercase">{t('home.more')}</h3>
    <ul class="grid gap-2 sm:grid-cols-2">
      {#each more as item (item.label)}
        <li>
          <a
            class="flex items-center gap-3 card p-3 transition-colors hover:border-accent/50"
            href={href(item.route)}
          >
            <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-tint/5">
              <Icon name={item.icon} class="size-5 text-muted" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block font-medium">{t(item.label)}</span>
              <span class="block truncate text-xs text-muted">{item.hint}</span>
            </span>
            <Icon name="chevron" class="size-4 text-muted" />
          </a>
        </li>
      {/each}
    </ul>
  </section>

  <p class="mt-8 flex items-start gap-2 text-xs text-muted">
    <Icon name="info" class="mt-px size-4 shrink-0" />
    <span>
      {t('home.storageNote')}
      <a class="underline hover:text-fg" href={href({ name: 'data' })}>{t('home.exportLink')}</a>
    </span>
  </p>
</PageLayout>
