import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

const REPO = 'lukas-puschnig/bit-of-a-stretch'
/** Always the newest APK: CI replaces it in the rolling release "android". */
export const APK_URL = `https://github.com/${REPO}/releases/download/android/bit-of-a-stretch.apk`
const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/tags/android`
const DISMISSED_KEY = 'update:dismissed'
/** GitHub allows 60 anonymous requests an hour; a few a day are plenty. */
const CHECK_EVERY_MS = 3 * 60 * 60_000

/** The build number in the release notes ("… Build 123 von abc1234 …"). */
export function buildFromNotes(notes: unknown): number | undefined {
  const match = typeof notes === 'string' ? /Build (\d+)/.exec(notes) : null
  return match ? Number(match[1]) : undefined
}

/**
 * Android app only: compares the installed build (its versionCode, which CI
 * sets to the run number) with the newest APK of the release. An app outside
 * the Play Store cannot install updates silently, so it offers the download;
 * Android then asks to install it over the current version.
 */
class AppUpdate {
  readonly native = Capacitor.isNativePlatform()
  installed = $state<number>()
  latest = $state<number>()
  dismissed = $state(Number(localStorage.getItem(DISMISSED_KEY)) || 0)

  readonly available = $derived(
    this.installed !== undefined && this.latest !== undefined && this.latest > this.installed,
  )
  /** Shown as a banner until dismissed for this build. */
  readonly announce = $derived(this.available && this.latest! > this.dismissed)

  private checkedAt = 0

  start() {
    if (!this.native) return
    void this.check()
    void App.addListener('resume', () => void this.check())
  }

  async check(force = false) {
    if (!this.native || (!force && Date.now() - this.checkedAt < CHECK_EVERY_MS)) return
    this.checkedAt = Date.now()
    try {
      this.installed ??= Number((await App.getInfo()).build) || undefined
      const response = await fetch(RELEASE_API, { cache: 'no-store' })
      if (!response.ok) return
      this.latest = buildFromNotes(((await response.json()) as { body?: unknown }).body)
    } catch {
      // Offline or rate-limited: try again next time.
    }
  }

  dismiss() {
    if (this.latest === undefined) return
    this.dismissed = this.latest
    localStorage.setItem(DISMISSED_KEY, String(this.latest))
  }
}

export const appUpdate = new AppUpdate()
