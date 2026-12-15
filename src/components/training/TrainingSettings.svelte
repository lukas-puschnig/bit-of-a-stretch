<script lang="ts">
  import { onMount } from 'svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { library } from '../../lib/stores/library.svelte'
  import {
    isNative,
    notificationPermission,
    requestNotifications,
    unlockSound,
    type Permission,
  } from '../../lib/training/alerts'
  import { REST_ALERTS, REST_OPTIONS, type RestAlert } from '../../lib/training/types'
  import { formatSeconds } from '../../lib/training/workout'
  import Switch from '../Switch.svelte'

  let permission = $state<Permission>('unsupported')
  onMount(() => void notificationPermission().then((p) => (permission = p)))

  function setBodyWeight(text: string) {
    const value = Number(text.replace(',', '.'))
    const valid = Number.isFinite(value) && value > 0 && value < 500
    void library.updateSettings({
      bodyWeight: text.trim() && valid ? Math.round(value * 10) / 10 : undefined,
    })
  }

  async function allow() {
    permission = await requestNotifications()
  }
</script>

<section class="flex flex-col gap-4 card p-4">
  <h3 class="text-xs font-medium tracking-wide text-muted uppercase">{t('tsettings.title')}</h3>

  <div class="grid gap-3 sm:grid-cols-2">
    <div>
      <label class="label" for="rest-default">{t('tsettings.restDefault')}</label>
      <select
        id="rest-default"
        class="field"
        value={String(library.settings.restDefault)}
        onchange={(e) => library.updateSettings({ restDefault: Number(e.currentTarget.value) })}
      >
        <option value="0">{t('rest.off')}</option>
        {#each REST_OPTIONS as seconds (seconds)}
          <option value={String(seconds)}>{formatSeconds(seconds)}</option>
        {/each}
      </select>
    </div>
    <div>
      <label class="label" for="rest-alert">{t('tsettings.restAlert')}</label>
      <select
        id="rest-alert"
        class="field"
        value={library.settings.restAlert}
        onchange={(e) => {
          unlockSound()
          void library.updateSettings({ restAlert: e.currentTarget.value as RestAlert })
        }}
      >
        {#each REST_ALERTS as alert (alert)}
          <option value={alert}>{t(`tsettings.alert.${alert}`)}</option>
        {/each}
      </select>
    </div>
  </div>

  <div>
    <label class="label" for="body-weight">{t('tsettings.bodyWeight')}</label>
    <input
      id="body-weight"
      class="field max-w-40"
      type="text"
      inputmode="decimal"
      autocomplete="off"
      placeholder="–"
      value={library.settings.bodyWeight === undefined
        ? ''
        : String(library.settings.bodyWeight).replace('.', ',')}
      onchange={(e) => setBodyWeight(e.currentTarget.value)}
    />
    <p class="mt-1 text-xs text-muted">{t('tsettings.bodyWeightHint')}</p>
  </div>

  <Switch
    label={t('tsettings.rpe')}
    hint={t('tsettings.rpeHint')}
    checked={library.settings.showRpe}
    onchange={(showRpe) => library.updateSettings({ showRpe })}
  />

  {#if permission !== 'unsupported'}
    <div class="flex items-center justify-between gap-4">
      <span class="min-w-0">
        <span class="block">{t('tsettings.notifications')}</span>
        <span class="block text-xs text-muted">
          {permission === 'denied' ? t('tsettings.denied') : t('tsettings.notificationsHint')}
        </span>
      </span>
      {#if permission === 'granted'}
        <span class="shrink-0 text-sm font-medium text-success">{t('tsettings.granted')}</span>
      {:else if permission === 'default' || isNative}
        <button type="button" class="btn-secondary shrink-0 px-3 py-1.5" onclick={allow}>
          {t('tsettings.allow')}
        </button>
      {/if}
    </div>
  {/if}
</section>
