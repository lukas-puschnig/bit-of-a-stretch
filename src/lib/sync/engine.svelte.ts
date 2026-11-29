import { Capacitor } from '@capacitor/core'
import { openStorage, type Collection, type Storage, type SyncDoc } from '../storage/db'
import { habits } from '../stores/habits.svelte'
import { library } from '../stores/library.svelte'
import { training } from '../stores/training.svelte'

/**
 * Keeps this device in step with the sync server (see server/).
 *
 * All data stays local and the app works fully offline. Every change lands in
 * the database's outbox; shortly afterwards, on start, when the app comes back
 * to the foreground and every few minutes, the outbox is sent and whatever
 * other devices changed is fetched. Per record, the newest change wins.
 */

const CONFIG_KEY = 'sync:config'
const LAST_KEY = 'sync:last'
/** Changes sent per request; the server takes up to 500. */
const BATCH = 200
const CHANGE_DELAY_MS = 2_000
const INTERVAL_MS = 5 * 60_000
const TIMEOUT_MS = 20_000

export interface SyncConfig {
  /** Address of api.php. */
  url: string
  token: string
  user: string
}

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'auth'

/** How the first sync of a device treats data on both sides. */
export type FirstSync = 'server' | 'merge'

export class SyncError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function readConfig(): SyncConfig | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null') as Partial<SyncConfig> | null
    return raw?.url && raw.token && raw.user ? (raw as SyncConfig) : undefined
  } catch {
    return undefined
  }
}

function readLast(): number | undefined {
  const value = Number(localStorage.getItem(LAST_KEY))
  return value > 0 ? value : undefined
}

/** Trims the address and accepts it with or without "api.php". */
export function normalizeUrl(input: string): string {
  let url = input.trim()
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`
  url = url.replace(/\/+$/, '')
  return /\.php$/i.test(url) ? url : `${url}/api.php`
}

async function call<T>(url: string, action: string, token?: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${url}?action=${action}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { 'X-Sync-Token': token }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    throw new SyncError(0, 'offline')
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new SyncError(response.status, data.error ?? response.statusText)
  return data
}

interface SyncResponse {
  changes: SyncDoc[]
  rejected: SyncDoc[]
  cursor: number
  more: boolean
}

class Sync {
  config = $state<SyncConfig | undefined>(readConfig())
  status = $state<SyncStatus>(readConfig() ? 'idle' : 'off')
  /** Last successful sync, epoch ms. */
  lastSync = $state<number | undefined>(readLast())
  /** Changes on this device that have not reached the server yet. */
  pending = $state(0)
  error = $state<string>()

  private storage: Storage | undefined
  private running: Promise<boolean> | undefined
  private again = false
  private timer: ReturnType<typeof setTimeout> | undefined

  /** Starts syncing in the background once the stores are loaded. */
  async start() {
    this.storage = await openStorage()
    this.pending = await this.storage.pendingCount()
    this.storage.onChange(() => {
      this.pending++
      this.schedule(CHANGE_DELAY_MS)
    })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.schedule(0)
      // Send what is pending before the app is put away.
      else if (this.pending) void this.syncNow()
    })
    window.addEventListener('online', () => this.schedule(0))
    setInterval(() => document.visibilityState === 'visible' && this.schedule(0), INTERVAL_MS)
    this.schedule(0)
  }

  schedule(delay: number) {
    if (!this.config) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.syncNow(), delay)
  }

  /** Sends and fetches until both sides agree. Resolves to whether it worked. */
  syncNow(): Promise<boolean> {
    if (this.running) {
      // Run once more afterwards, for changes made meanwhile.
      this.again = true
      return this.running
    }
    this.running = this.run().finally(() => {
      this.running = undefined
      if (this.again) {
        this.again = false
        this.schedule(0)
      }
    })
    return this.running
  }

  private async run(): Promise<boolean> {
    const config = this.config
    const storage = this.storage
    if (!config || !storage) return false
    this.status = 'syncing'
    // A plain local collection, not reactive state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const affected = new Set<Collection>()
    try {
      let cursor = await storage.syncCursor()
      // Bounded, so a server that keeps answering "more" cannot loop forever.
      for (let round = 0; round < 1000; round++) {
        const changes = await storage.pendingChanges(BATCH)
        const sent = changes.map(({ c, id, t }) => ({ c, id, t }))
        const response = await call<SyncResponse>(config.url, 'sync', config.token, {
          since: cursor,
          changes,
        })
        await storage.acknowledge(sent)
        const applied = await storage.applyRemote(
          [...response.rejected, ...response.changes],
          response.cursor,
          sent,
        )
        applied.forEach((c) => affected.add(c))
        cursor = response.cursor
        if (changes.length < BATCH && !response.more) break
      }
      this.lastSync = Date.now()
      localStorage.setItem(LAST_KEY, String(this.lastSync))
      this.status = 'idle'
      this.error = undefined
      return true
    } catch (error) {
      if (error instanceof SyncError && error.status === 401) this.status = 'auth'
      else if (error instanceof SyncError && error.status === 0) this.status = 'offline'
      else {
        console.error(error)
        this.status = 'error'
        this.error = error instanceof Error ? error.message : String(error)
      }
      return false
    } finally {
      this.pending = await storage.pendingCount()
      await reloadStores(affected)
    }
  }

  /**
   * Signs in and returns how many records the server already has, so the
   * caller can choose how the first sync goes (see `firstSync`).
   */
  async signIn(address: string, name: string, password: string): Promise<number> {
    const url = normalizeUrl(address)
    const device = Capacitor.isNativePlatform() ? 'Android-App' : `Browser (${navigator.platform})`
    const { token, user } = await call<{ token: string; user: string }>(url, 'login', undefined, {
      name: name.trim(),
      password,
      device,
    })
    const { docs } = await call<{ docs: number }>(url, 'status', token)
    // Saved only after the first sync was chosen, see firstSync.
    this.pendingConfig = { url, token, user }
    return docs
  }

  private pendingConfig: SyncConfig | undefined

  /**
   * Completes signing in. `server` replaces this device's data with the
   * server's; `merge` adds this device's data, and where both have the same
   * record, the server's version stays.
   */
  async firstSync(mode: FirstSync): Promise<boolean> {
    const storage = this.storage ?? (await openStorage())
    this.storage = storage
    const config = this.pendingConfig
    if (!config) return false
    if (mode === 'server') await storage.clearSynced()
    else {
      await storage.resetSync()
      // An old timestamp, so on conflicts the server's record wins.
      await storage.queueAll(1)
    }
    this.config = config
    this.pendingConfig = undefined
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
    const ok = await this.syncNow()
    // After taking over the server's data, every store starts fresh.
    if (mode === 'server') await reloadStores(new Set(['meta']))
    return ok
  }

  cancelSignIn() {
    if (this.pendingConfig) {
      void call(this.pendingConfig.url, 'logout', this.pendingConfig.token, {}).catch(() => {})
    }
    this.pendingConfig = undefined
  }

  /** Signs this device out; its data stays, but no longer syncs. */
  async signOut() {
    const config = this.config
    this.config = undefined
    this.status = 'off'
    this.lastSync = undefined
    this.error = undefined
    clearTimeout(this.timer)
    localStorage.removeItem(CONFIG_KEY)
    localStorage.removeItem(LAST_KEY)
    await this.storage?.resetSync()
    this.pending = 0
    if (config) await call(config.url, 'logout', config.token, {}).catch(() => {})
  }
}

/** Reloads the stores whose data a sync changed; `meta` touches all of them. */
async function reloadStores(changed: Set<Collection>) {
  if (!changed.size) return
  const all = changed.has('meta')
  const any = (...cs: Collection[]) => all || cs.some((c) => changed.has(c))
  await Promise.all([
    any('exercises', 'routines') && library.reload(),
    any('lifts', 'templates', 'workouts') && training.reload(),
    any('habits', 'habitLogs', 'todos') && habits.reload(),
  ])
}

export const sync = new Sync()
