<script lang="ts">
  import type { Snippet } from 'svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { MUSCLES, type Lift, type Muscle } from '../../lib/training/types'
  import Icon from '../Icon.svelte'

  interface Props {
    lifts: Lift[]
    /** Trailing content per row, e.g. edit and delete buttons. */
    actions?: Snippet<[Lift]>
    /** Makes the whole row a button. */
    onselect?: (lift: Lift) => void
    /** Ids shown as selected, e.g. already added. */
    selected?: ReadonlySet<string>
    /** Classes for the sticky search bar, so it sits below the surrounding header. */
    stickyClass?: string
    /** Offers to create an exercise, named after the search if there is one. */
    oncreate?: (name: string) => void
  }

  let { lifts, actions, onselect, selected, stickyClass = 'top-0', oncreate }: Props = $props()

  type Filter = Muscle | 'all' | 'custom'
  let query = $state('')
  let filter = $state<Filter>('all')

  const matches = $derived.by(() => {
    const q = query.trim().toLocaleLowerCase()
    if (!q) return lifts
    return lifts.filter((l) =>
      `${l.name} ${t(`muscle.${l.muscle}`)}`.toLocaleLowerCase().includes(q),
    )
  })

  const counts = $derived(
    matches.reduce(
      (map, l) => map.set(l.muscle, (map.get(l.muscle) ?? 0) + 1),
      new Map<Filter, number>([['custom', matches.filter((l) => l.custom).length]]),
    ),
  )

  const groups = $derived(
    MUSCLES.map((muscle) => ({
      muscle,
      items: matches.filter(
        (l) =>
          l.muscle === muscle &&
          (filter === 'all' || filter === muscle || (filter === 'custom' && l.custom)),
      ),
    })).filter((g) => g.items.length > 0),
  )

  const FILTERS: Filter[] = ['all', 'custom', ...MUSCLES]
  const label = (f: Filter) =>
    f === 'all' ? t('library.all') : f === 'custom' ? t('lifts.custom') : t(`muscle.${f}`)
</script>

<div class="sticky z-10 -mx-4 bg-bg/90 px-4 pt-1 pb-3 backdrop-blur {stickyClass}">
  <label class="relative block">
    <span class="sr-only">{t('library.search')}</span>
    <Icon name="search" class="pointer-events-none absolute top-3 left-3 size-5 text-muted" />
    <input class="field pl-10" type="search" placeholder={t('library.search')} bind:value={query} />
  </label>
  <div
    class="-mx-4 mt-3 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4"
    role="group"
    aria-label={t('library.filter')}
  >
    {#each FILTERS as option (option)}
      {@const count = option === 'all' ? matches.length : (counts.get(option) ?? 0)}
      {#if option === 'all' || count > 0}
        <button
          type="button"
          class={[
            'shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
            filter === option
              ? 'border-transparent bg-fg text-bg'
              : 'border-line text-muted hover:border-muted hover:text-fg',
          ]}
          aria-pressed={filter === option}
          onclick={() => (filter = option)}
        >
          {label(option)}
          <span class="ml-1 tabular-nums opacity-60">{count}</span>
        </button>
      {/if}
    {/each}
  </div>
</div>

{#each groups as group (group.muscle)}
  <section class="mt-4 first-of-type:mt-1">
    <h3 class="mb-2 px-1 text-xs font-semibold tracking-wide text-muted uppercase">
      {t(`muscle.${group.muscle}`)}
    </h3>
    <ul class="flex flex-col overflow-hidden card">
      {#each group.items as lift (lift.id)}
        {@const isSelected = selected?.has(lift.id)}
        <li class="flex items-center gap-2 border-b border-line/50 pr-2 last:border-b-0">
          <svelte:element
            this={onselect ? 'button' : 'div'}
            type={onselect ? 'button' : undefined}
            class="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left"
            onclick={onselect ? () => onselect(lift) : undefined}
            role={onselect ? undefined : 'presentation'}
          >
            <span
              class={[
                'grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold uppercase',
                isSelected ? 'bg-accent text-white' : 'bg-tint/6 text-muted',
              ]}
            >
              {#if isSelected}<Icon name="check" class="size-4" />{:else}{lift.name.slice(
                  0,
                  1,
                )}{/if}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{lift.name}</span>
              <span class="block truncate text-xs text-muted">
                {t(`tracking.${lift.tracking}`)}{lift.custom ? ` · ${t('lifts.custom')}` : ''}
              </span>
            </span>
          </svelte:element>
          {@render actions?.(lift)}
        </li>
      {/each}
    </ul>
  </section>
{:else}
  <p class="py-8 text-center text-muted">{t('library.empty')}</p>
{/each}

{#if oncreate}
  <button
    type="button"
    class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-4 font-medium text-muted transition-colors hover:border-accent hover:text-accent"
    onclick={() => oncreate(query.trim())}
  >
    <Icon name="plus" class="size-5 shrink-0" />
    <span class="truncate">
      {query.trim() ? t('library.createNamed', { name: query.trim() }) : t('lifts.create')}
    </span>
  </button>
{/if}
