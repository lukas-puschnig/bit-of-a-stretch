<script lang="ts">
  import { EMOJI_GROUPS, loadEmojis, searchEmojis, type Emoji } from '../../lib/habits/emoji'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import Icon from '../Icon.svelte'

  interface Props {
    value: string | undefined
  }

  let { value = $bindable() }: Props = $props()

  // Quick picks for habits; everything else via "All emojis" or the keyboard.
  const EMOJIS = [
    '💧',
    '☕',
    '🍵',
    '🥗',
    '🍎',
    '💊',
    '🦷',
    '🚿',
    '🛏️',
    '😴',
    '🧘',
    '🤸',
    '🏃',
    '🚶',
    '🚴',
    '🏋️',
    '🧠',
    '📖',
    '✍️',
    '📝',
    '💻',
    '📧',
    '📞',
    '🗓️',
    '🇪🇸',
    '🎧',
    '🎸',
    '🌱',
    '🧹',
    '🧺',
    '🛒',
    '💰',
    '☀️',
    '🌙',
    '🔥',
    '⭐',
    '❤️',
    '✅',
    '⚡',
    '🎯',
  ]

  let open = $state(false)
  let all = $state<Emoji[]>([])
  let failed = $state(false)
  let query = $state('')
  let group = $state<number>(EMOJI_GROUPS[0].id)

  const shown = $derived(
    query.trim() ? searchEmojis(all, query) : all.filter((e) => e.group === group),
  )

  function toggleAll() {
    open = !open
    if (open && !all.length) {
      failed = false
      loadEmojis(i18n.locale).then(
        (list) => (all = list),
        () => (failed = true),
      )
    }
  }

  function pick(e: string) {
    value = value === e ? undefined : e
  }

  /** First grapheme; an emoji can consist of several characters. */
  function first(text: string): string | undefined {
    const seg = new Intl.Segmenter(i18n.locale, { granularity: 'grapheme' }).segment(text.trim())
    return [...seg][0]?.segment
  }
</script>

{#snippet cell(e: string, label: string)}
  <button
    type="button"
    class={[
      'grid h-9 place-items-center rounded-lg text-[20px] transition-colors',
      value === e ? 'bg-accent/15 ring-1 ring-accent' : 'hover:bg-tint/5',
    ]}
    title={label}
    aria-label={label}
    aria-pressed={value === e}
    onclick={() => pick(e)}>{e}</button
  >
{/snippet}

<div class="flex flex-col gap-2">
  <div class="grid grid-cols-8 gap-1">
    {#each EMOJIS as e (e)}
      {@render cell(e, `Emoji ${e}`)}
    {/each}
  </div>
  <div class="flex flex-wrap items-center gap-2">
    <input
      class="field w-20 text-center text-[20px]"
      value={value ?? ''}
      placeholder="…"
      aria-label={t('habits.emoji.custom')}
      oninput={(e) => (value = first(e.currentTarget.value) || undefined)}
    />
    <button
      type="button"
      class="btn-secondary px-3 py-1.5"
      aria-expanded={open}
      onclick={toggleAll}
    >
      {open ? t('habits.emoji.less') : t('habits.emoji.all')}
    </button>
    {#if value}
      <button type="button" class="text-xs text-muted underline" onclick={() => (value = undefined)}
        >{t('habits.emoji.none')}</button
      >
    {/if}
  </div>

  {#if open}
    <div class="flex flex-col gap-2 rounded-xl border border-line p-2">
      <label class="relative">
        <Icon
          name="search"
          class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
        />
        <input
          class="field pl-9"
          type="search"
          bind:value={query}
          placeholder={t('habits.emoji.search')}
          aria-label={t('habits.emoji.searchLabel')}
          enterkeyhint="search"
        />
      </label>
      {#if !query.trim()}
        <div
          class="flex gap-1 overflow-x-auto"
          role="tablist"
          aria-label={t('habits.emoji.groups')}
        >
          {#each EMOJI_GROUPS as g (g.id)}
            {@const label = t(`habits.emoji.group.${g.id}`)}
            <button
              type="button"
              role="tab"
              class={[
                'grid size-9 shrink-0 place-items-center rounded-lg text-[18px]',
                group === g.id ? 'bg-accent/15' : 'opacity-60 hover:opacity-100',
              ]}
              title={label}
              aria-label={label}
              aria-selected={group === g.id}
              onclick={() => (group = g.id)}>{g.icon}</button
            >
          {/each}
        </div>
      {/if}
      <div class="max-h-64 overflow-y-auto">
        {#if failed}
          <p class="p-2 text-xs text-muted">{t('habits.emoji.failed')}</p>
        {:else if !all.length}
          <p class="p-2 text-xs text-muted">{t('habits.emoji.loading')}</p>
        {:else if !shown.length}
          <p class="p-2 text-xs text-muted">{t('habits.emoji.nothing')}</p>
        {:else}
          <div class="grid grid-cols-8 gap-1">
            {#each shown as e (e.emoji)}
              {@render cell(e.emoji, e.label)}
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</div>
