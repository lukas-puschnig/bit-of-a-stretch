/** Hash-based routing, which works on static hosting like GitHub Pages without rewrites. */

export type Route =
  | { name: 'home' }
  | { name: 'play'; routine: string }
  | { name: 'edit-routine'; routine?: string }
  | { name: 'exercises' }
  | { name: 'data' }
  | { name: 'training' }
  | { name: 'workout' }
  | { name: 'workout-detail'; id: string }
  | { name: 'edit-template'; id?: string }
  | { name: 'lifts' }
  | { name: 'lift-stats'; id: string }
  | { name: 'habits' }

export function parseHash(hash: string): Route {
  const [first, second, third] = hash
    .replace(/^#\/?/, '')
    .split('/')
    .map((part) => decodeURIComponent(part))
  if (first === 'play' && second) return { name: 'play', routine: second }
  if (first === 'routines' && second === 'new') return { name: 'edit-routine' }
  if (first === 'routines' && second && third === 'edit') {
    return { name: 'edit-routine', routine: second }
  }
  if (first === 'exercises') return { name: 'exercises' }
  if (first === 'data') return { name: 'data' }
  if (first === 'workout') return { name: 'workout' }
  if (first === 'habits') return { name: 'habits' }
  if (first === 'training') {
    if (second === 'exercises' && third) return { name: 'lift-stats', id: third }
    if (second === 'exercises') return { name: 'lifts' }
    if (second === 'history' && third) return { name: 'workout-detail', id: third }
    if (second === 'templates' && third === 'new') return { name: 'edit-template' }
    if (second === 'templates' && third) return { name: 'edit-template', id: third }
    return { name: 'training' }
  }
  return { name: 'home' }
}

export function href(route: Route): string {
  const enc = encodeURIComponent
  switch (route.name) {
    case 'home':
      return '#/'
    case 'play':
      return `#/play/${enc(route.routine)}`
    case 'edit-routine':
      return route.routine ? `#/routines/${enc(route.routine)}/edit` : '#/routines/new'
    case 'exercises':
      return '#/exercises'
    case 'data':
      return '#/data'
    case 'training':
      return '#/training'
    case 'workout':
      return '#/workout'
    case 'workout-detail':
      return `#/training/history/${enc(route.id)}`
    case 'edit-template':
      return `#/training/templates/${route.id ? enc(route.id) : 'new'}`
    case 'lifts':
      return '#/training/exercises'
    case 'lift-stats':
      return `#/training/exercises/${enc(route.id)}`
    case 'habits':
      return '#/habits'
  }
}
