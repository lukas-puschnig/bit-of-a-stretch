import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { router } from './router.svelte'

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
    if (!router.back()) void App.minimizeApp()
  })
}
