<script lang="ts">
  import type { Snippet } from 'svelte'
  import { href, type Route } from '../lib/router.svelte'
  import { t } from '../lib/i18n/i18n.svelte'
  import { training } from '../lib/stores/training.svelte'
  import AppHeader from './AppHeader.svelte'
  import Icon from './Icon.svelte'
  import Logo from './Logo.svelte'
  import TabBar from './TabBar.svelte'

  interface Props {
    title: string
    back?: Route
    /** Top-level pages get the section tabs at the bottom. */
    tabs?: boolean
    /** Shows the logo instead of a back button, for the section start pages. */
    brand?: boolean
    children: Snippet
  }

  let { title, back, tabs = false, brand = false, children }: Props = $props()
</script>

<div class="min-h-dvh">
  <div
    data-sticky-top
    class="sticky top-0 z-10 border-b border-line/60 bg-bg/85 pt-safe backdrop-blur"
  >
    <div class="mx-auto max-w-3xl">
      <AppHeader {title}>
        {#snippet start()}
          {#if back}
            <a class="icon-btn" href={href(back)} aria-label={t('common.back')}>
              <Icon name="back" />
            </a>
          {:else if brand}
            <a class="ml-1.5 block" href={href({ name: 'home' })} aria-label="Bit of a Stretch">
              <Logo class="size-8" />
            </a>
          {/if}
        {/snippet}
      </AppHeader>
    </div>
  </div>
  <main
    class={[
      'mx-auto max-w-3xl px-4 pt-6',
      tabs
        ? training.active
          ? 'pb-[calc(9rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'
        : 'pb-[max(2rem,env(safe-area-inset-bottom))]',
    ]}
  >
    {@render children()}
  </main>
  {#if tabs}
    <TabBar />
  {/if}
</div>
