/**
 * Keeps the focused text field visible when the on-screen keyboard opens.
 *
 * When the keyboard shrinks the viewport, the browser scrolls the field just
 * into view, which can put it under a sticky header (the workout header with
 * its stats and rest bar is tall), so the field seems to vanish upwards. Once
 * the viewport has settled, this moves the field into the middle of what is
 * left between the sticky header and the keyboard.
 */

const MARGIN = 12
/** Time for the keyboard to open and the viewport to settle. */
const SETTLE_MS = 350

function isTextField(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return true
  if (!(el instanceof HTMLInputElement)) return false
  return !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type)
}

/** Bottom edge of the sticky headers pinned at the top (marked `data-sticky-top`). */
function coveredTop(): number {
  let top = 0
  for (const el of document.querySelectorAll<HTMLElement>('[data-sticky-top]')) {
    const rect = el.getBoundingClientRect()
    if (rect.top <= 1 && rect.bottom > top) top = rect.bottom
  }
  return top
}

function reveal(field: Element) {
  if (document.activeElement !== field || field.closest('dialog')) return
  const viewport = window.visualViewport
  const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
  const top = coveredTop()
  const rect = field.getBoundingClientRect()
  if (rect.top >= top + MARGIN && rect.bottom <= bottom - MARGIN) return
  const target = top + Math.max(MARGIN, (bottom - top - rect.height) / 2)
  window.scrollBy({ top: rect.top - target, behavior: 'smooth' })
}

export function keepFieldVisible() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = (delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const field = document.activeElement
      if (isTextField(field)) reveal(field)
    }, delay)
  }
  document.addEventListener('focusin', (event) => {
    if (isTextField(event.target)) schedule(SETTLE_MS)
  })
  // The keyboard opening (or switching layout) resizes the visual viewport.
  window.visualViewport?.addEventListener('resize', () => schedule(80))
  window.addEventListener('resize', () => schedule(80))
}
