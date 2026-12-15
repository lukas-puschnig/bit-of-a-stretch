/**
 * Keeps the focused text field visible when the on-screen keyboard opens.
 *
 * When the keyboard shrinks the viewport, the browser scrolls the field just
 * into view, which can put it under a sticky header (the workout header with
 * its stats, overview and rest bar is tall), so the field seems to vanish.
 * While the keyboard settles, this nudges the page by the least amount that
 * puts the field between the sticky header and the keyboard.
 *
 * It scrolls instantly rather than smoothly, so it never races the browser's
 * own scrolling, and it stops as soon as the user touches the screen, so a
 * swipe while a field is focused is never pulled back.
 */

const MARGIN = 16
/** Checks after focusing, while the keyboard opens and the viewport settles (ms). */
const CHECKS = [120, 320, 650]
/** After the viewport stops changing (ms). */
const RESIZE_DELAY = 100
/** How long after focusing the viewport may still be settling (ms). */
const WATCH_MS = 1500

function isTextField(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return true
  if (!(el instanceof HTMLInputElement)) return false
  return !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type)
}

/** The part of the layout viewport that is actually visible, in client coordinates. */
function visibleArea(): { top: number; bottom: number } {
  const viewport = window.visualViewport
  const top = viewport?.offsetTop ?? 0
  const bottom = viewport ? top + viewport.height : window.innerHeight
  // Sticky headers pinned at the top (marked `data-sticky-top`) cover the page below them.
  let covered = top
  for (const el of document.querySelectorAll<HTMLElement>('[data-sticky-top]')) {
    const rect = el.getBoundingClientRect()
    if (rect.top <= top + 1 && rect.bottom > covered) covered = rect.bottom
  }
  return { top: covered, bottom }
}

function reveal(field: HTMLElement) {
  if (document.activeElement !== field) return
  // Fields in dialogs or in the sticky header itself are already in view.
  if (field.closest('dialog, [data-sticky-top]')) return
  const area = visibleArea()
  // Too little room left (e.g. landscape with keyboard): leave it to the browser.
  if (area.bottom - area.top < 80) return
  const rect = field.getBoundingClientRect()
  let by = 0
  if (rect.top < area.top + MARGIN) by = rect.top - (area.top + MARGIN)
  else if (rect.bottom > area.bottom - MARGIN) {
    by = rect.bottom - (area.bottom - MARGIN)
    // Never push the field's top under the header.
    by = Math.min(by, rect.top - (area.top + MARGIN))
  }
  if (Math.abs(by) >= 2) window.scrollBy({ top: by, behavior: 'instant' })
}

export function keepFieldVisible() {
  const timers: ReturnType<typeof setTimeout>[] = []
  /** Until when viewport changes count as the keyboard opening. */
  let watchUntil = 0

  const clear = () => {
    for (const timer of timers.splice(0)) clearTimeout(timer)
  }
  const check = (delay: number) => {
    timers.push(
      setTimeout(() => {
        const field = document.activeElement
        if (isTextField(field)) reveal(field)
      }, delay),
    )
  }

  document.addEventListener('focusin', (event) => {
    clear()
    if (!isTextField(event.target)) return
    watchUntil = Date.now() + WATCH_MS
    CHECKS.forEach(check)
  })
  // The user takes over: no more corrections until the next focus.
  const stop = () => {
    watchUntil = 0
    clear()
  }
  window.addEventListener('touchmove', stop, { passive: true })
  window.addEventListener('wheel', stop, { passive: true })

  // The keyboard opening (or switching layout) resizes the viewport.
  const resized = () => {
    if (Date.now() > watchUntil) return
    clear()
    check(RESIZE_DELAY)
  }
  window.visualViewport?.addEventListener('resize', resized)
  window.addEventListener('resize', resized)
}
