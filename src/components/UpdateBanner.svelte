<script lang="ts">
  import { APK_URL, appUpdate } from '../lib/appUpdate.svelte'
  import { t } from '../lib/i18n/i18n.svelte'
  import Icon from './Icon.svelte'
</script>

{#if appUpdate.announce}
  <div class="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-safe">
    <div
      class="pointer-events-auto mt-2 flex items-center gap-1 rounded-full border border-line bg-surface py-1 pr-1 pl-4 text-sm shadow-2xl"
      role="status"
    >
      <span class="font-medium">{t('update.available', { build: appUpdate.latest ?? '' })}</span>
      <a class="ml-1 rounded-full bg-accent px-3 py-1 font-semibold text-white" href={APK_URL}
        >{t('update.download')}</a
      >
      <button
        type="button"
        class="icon-btn size-8"
        aria-label={t('update.dismiss')}
        onclick={() => appUpdate.dismiss()}
      >
        <Icon name="close" class="size-4" />
      </button>
    </div>
  </div>
{/if}
