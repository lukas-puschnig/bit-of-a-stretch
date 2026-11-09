/**
 * Remembers the last routine started on this device, so the home screen can
 * offer it first. A convenience only: losing it is harmless.
 */
const KEY = 'bit-of-a-stretch:last-routine'

export function lastRoutine(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined
  } catch {
    return undefined
  }
}

export function rememberRoutine(name: string) {
  try {
    localStorage.setItem(KEY, name)
  } catch {
    // Storage blocked, e.g. in a private window.
  }
}
