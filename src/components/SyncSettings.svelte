<script lang="ts">
  import { i18n, t } from '../lib/i18n/i18n.svelte'
  import { library } from '../lib/stores/library.svelte'
  import { sync, SyncError, type FirstSync } from '../lib/sync/engine.svelte'
  import Icon from './Icon.svelte'

  let url = $state('')
  let name = $state('')
  let password = $state('')
  let busy = $state(false)
  let error = $state<string>()
  /** Records already on the server, while the first sync is being chosen. */
  let serverDocs = $state<number>()

  function describe(e: unknown): string {
    if (e instanceof SyncError) {
      if (e.status === 0) return t('sync.unreachable')
      if (e.status === 401) return t('sync.wrongLogin')
      if (e.status === 429) return t('sync.tooMany')
      return t('sync.serverError', { message: e.message })
    }
    return String(e)
  }

  async function signIn(event: SubmitEvent) {
    event.preventDefault()
    busy = true
    error = undefined
    try {
      const docs = await sync.signIn(url, name, password)
      password = ''
      // An empty server simply gets this device's data.
      if (docs === 0) await finish('merge')
      else serverDocs = docs
    } catch (e) {
      error = describe(e)
    } finally {
      busy = false
    }
  }

  async function finish(mode: FirstSync) {
    if (mode === 'server' && !confirm(t('sync.confirmReplace'))) return
    busy = true
    serverDocs = undefined
    await sync.firstSync(mode)
    // A server without stretching data still leaves the bundled exercises.
    if (library.exercises.length === 0) await library.addMissingCatalog(library.settings.language)
    busy = false
  }

  function cancel() {
    sync.cancelSignIn()
    serverDocs = undefined
  }

  const when = $derived(
    sync.lastSync
      ? new Date(sync.lastSync).toLocaleString(i18n.locale, {
          dateStyle: 'short',
          timeStyle: 'short',
        })
      : undefined,
  )
</script>

<section class="flex flex-col gap-4 card p-4">
  <h2 class="flex items-center gap-2 font-semibold">
    <Icon name="cloud" class="size-5 text-muted" />
    {t('sync.title')}
  </h2>

  {#if sync.config && sync.status !== 'auth'}
    <div class="flex items-start gap-3">
      <span
        class={[
          'mt-1.5 size-2.5 shrink-0 rounded-full',
          sync.status === 'idle' && 'bg-success',
          sync.status === 'syncing' && 'animate-pulse bg-accent',
          sync.status === 'offline' && 'bg-warning',
          sync.status === 'error' && 'bg-danger',
        ]}
        aria-hidden="true"
      ></span>
      <div class="min-w-0 text-sm">
        <p>{t('sync.signedInAs', { user: sync.config.user })}</p>
        <p class="text-muted">
          {#if sync.status === 'syncing'}
            {t('sync.syncing')}
          {:else if sync.status === 'offline'}
            {t('sync.offline')}
          {:else if sync.status === 'error'}
            {t('sync.failed', { message: sync.error ?? '' })}
          {:else if when}
            {t('sync.lastSync', { when })}
          {/if}
          {#if sync.pending > 0 && sync.status !== 'syncing'}
            · {t('sync.pending', { count: sync.pending })}
          {/if}
        </p>
        <p class="truncate text-xs text-muted">{sync.config.url}</p>
      </div>
    </div>
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        class="btn-secondary"
        disabled={sync.status === 'syncing'}
        onclick={() => sync.syncNow()}
      >
        <Icon
          name="refresh"
          class={['size-4', sync.status === 'syncing' && 'animate-spin'].filter(Boolean).join(' ')}
        />
        {t('sync.now')}
      </button>
      <button
        type="button"
        class="btn-secondary"
        onclick={() => confirm(t('sync.confirmSignOut')) && sync.signOut()}
      >
        {t('sync.signOut')}
      </button>
    </div>
  {:else if serverDocs !== undefined}
    <p class="text-sm">{t('sync.serverHasData', { count: serverDocs })}</p>
    <div class="flex flex-col gap-2">
      <button
        type="button"
        class="btn-primary justify-start text-left"
        disabled={busy}
        onclick={() => finish('server')}
      >
        <Icon name="download" class="size-4 shrink-0" />
        <span>
          <span class="block">{t('sync.useServer')}</span>
          <span class="block text-xs font-normal opacity-80">{t('sync.useServerHint')}</span>
        </span>
      </button>
      <button
        type="button"
        class="btn-secondary justify-start text-left"
        disabled={busy}
        onclick={() => finish('merge')}
      >
        <Icon name="swap" class="size-4 shrink-0" />
        <span>
          <span class="block">{t('sync.merge')}</span>
          <span class="block text-xs font-normal text-muted">{t('sync.mergeHint')}</span>
        </span>
      </button>
      <button type="button" class="self-start text-xs text-muted underline" onclick={cancel}>
        {t('common.cancel')}
      </button>
    </div>
  {:else}
    {#if sync.status === 'auth'}
      <p class="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-warning">{t('sync.expired')}</p>
    {:else}
      <p class="text-sm text-muted">{t('sync.hint')}</p>
    {/if}
    <form class="flex flex-col gap-3" onsubmit={signIn}>
      <label>
        <span class="label">{t('sync.server')}</span>
        <input
          class="field"
          type="url"
          inputmode="url"
          autocomplete="url"
          placeholder="https://example.org/sync/api.php"
          required
          bind:value={url}
        />
      </label>
      <div class="grid gap-3 sm:grid-cols-2">
        <label>
          <span class="label">{t('sync.name')}</span>
          <input
            class="field"
            autocomplete="username"
            autocapitalize="none"
            required
            bind:value={name}
          />
        </label>
        <label>
          <span class="label">{t('sync.password')}</span>
          <input
            class="field"
            type="password"
            autocomplete="current-password"
            required
            bind:value={password}
          />
        </label>
      </div>
      {#if error}
        <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>
      {/if}
      <button type="submit" class="btn-primary self-start" disabled={busy}>
        {busy ? t('sync.signingIn') : t('sync.signIn')}
      </button>
    </form>
  {/if}
</section>
