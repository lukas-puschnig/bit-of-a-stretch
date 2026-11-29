/** Typing pauses longer than this trigger a save. */
export const AUTOSAVE_DELAY_MS = 400

/**
 * Runs the latest scheduled save once changes pause. Anything pending is saved
 * right away when the page is hidden (app switched, screen off, tab closed)
 * or when the editor goes away, so no change is lost.
 */
export class AutoSaver {
  private timer: ReturnType<typeof setTimeout> | undefined
  private pending: (() => Promise<unknown>) | undefined
  private running: Promise<unknown> = Promise.resolve()

  constructor(private readonly delay = AUTOSAVE_DELAY_MS) {
    document.addEventListener('visibilitychange', this.onHide)
    window.addEventListener('pagehide', this.onPageHide)
  }

  schedule(save: () => Promise<unknown>) {
    this.pending = save
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.delay)
  }

  /** Saves now if anything is pending; resolves once all saves so far are done. */
  flush(): Promise<unknown> {
    clearTimeout(this.timer)
    const save = this.pending
    this.pending = undefined
    // Saves run one after another, so a rename cannot overtake the save before it.
    if (save) this.running = this.running.then(save, save)
    return this.running
  }

  /** Drops a pending save, e.g. before deleting. */
  cancel() {
    clearTimeout(this.timer)
    this.pending = undefined
  }

  destroy() {
    void this.flush()
    document.removeEventListener('visibilitychange', this.onHide)
    window.removeEventListener('pagehide', this.onPageHide)
  }

  private onHide = () => {
    if (document.visibilityState === 'hidden') void this.flush()
  }

  private onPageHide = () => void this.flush()
}
