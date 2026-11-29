/** 75 → "1:15", 3725 → "1:02:05" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const seconds = String(s % 60).padStart(2, '0')
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`
}

/** Countdown digits, always plain seconds: 90 → "90". */
export function formatCountdown(seconds: number): string {
  return String(Math.max(0, Math.floor(seconds)))
}

/** Durations of exercises, rests and switches, always in seconds: 90 → "90 s". */
export function formatDuration(totalSeconds: number): string {
  return `${Math.max(0, Math.floor(totalSeconds))} s`
}

/** `name`, or `name 2`, `name 3`, … if that is taken. */
export function freeName(name: string, taken: Iterable<string>): string {
  const names = new Set(taken)
  if (!names.has(name)) return name
  let n = 2
  while (names.has(`${name} ${n}`)) n++
  return `${name} ${n}`
}

export function createId(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32)
  // randomUUID needs a secure context, which a phone on the LAN dev server is not.
  const suffix = Math.random().toString(36).slice(2, 8)
  return slug ? `${slug}-${suffix}` : suffix
}
