import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { router } from './router.svelte'

/** Close handlers of open popup menus, newest last. */
const closers: (() => void)[] = []

/**
 * Registers an open popup menu, so the back gesture closes it first.
 * Returns the function that unregisters it; fits a `$effect` cleanup:
 * `$effect(() => { if (open) return onBack(() => (open = false)) })`.
 */
export function onBack(close: () => void): () => void {
  closers.push(close)
  return () => {
    const index = closers.lastIndexOf(close)
    if (index >= 0) closers.splice(index, 1)
  }
}

/**
 * Android's back gesture: without a handler the app would close on every
 * swipe. Instead it first closes an open sheet or menu, then goes up to the
 * section's overview; only on an overview does it send the app to the
 * background (not closed, so a running workout or timer keeps its state).
 */
export function startBackButton() {
  if (!Capacitor.isNativePlatform()) return
  void App.addListener('backButton', () => {
    const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
    const top = dialogs[dialogs.length - 1]
    if (top) {
      // Like Escape: the dialog's own close handling runs.
      top.close()
      return
    }
    const close = closers.pop()
    if (close) {
      close()
      return
    }
    if (!router.back()) void App.minimizeApp()
  })
}
