import { backTarget, href, parseHash, type Route } from './routes'

export { href, type Route }

/** Returns false to keep the user on the current page. */
export type LeaveGuard = () => boolean

class Router {
  route = $state<Route>(parseHash(location.hash))
  /** The page before the current one, for pages reached from several places. */
  previous: Route | undefined
  private guard: LeaveGuard | undefined

  constructor() {
    window.addEventListener('hashchange', () => {
      const next = parseHash(location.hash)
      if (this.guard && !this.guard()) {
        // Links and the back button have already changed the hash; put it back.
        history.replaceState(null, '', href(this.route))
        return
      }
      this.guard = undefined
      this.previous = this.route
      this.route = next
    })
  }

  go(route: Route, { replace = false } = {}) {
    if (replace) {
      history.replaceState(null, '', href(route))
      this.route = route
    } else {
      location.hash = href(route)
    }
  }

  /** Goes one level up; false on a section overview, where there is nothing above. */
  back(): boolean {
    const target = backTarget(this.route, this.previous)
    if (!target) return false
    this.go(target)
    return true
  }

  /** Asks `guard` before any navigation away from the current page; returns the cleanup. */
  guardLeave(guard: LeaveGuard): () => void {
    this.guard = guard
    return () => {
      if (this.guard === guard) this.guard = undefined
    }
  }
}

export const router = new Router()
