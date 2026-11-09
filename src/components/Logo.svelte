<script lang="ts">
  /** The app mark, same drawing as assets/icon.svg. */
  interface Props {
    class?: string
  }

  let { class: className = 'size-8' }: Props = $props()
  const id = $props.id()
</script>

<svg class={className} viewBox="0 0 512 512" aria-hidden="true">
  <defs>
    <linearGradient id="{id}-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fb7185" />
      <stop offset="0.45" stop-color="#f43f5e" />
      <stop offset="1" stop-color="#7c3aed" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="120" fill="url(#{id}-bg)" />
  <circle
    cx="256"
    cy="256"
    r="138"
    fill="none"
    stroke="#fff"
    stroke-opacity="0.22"
    stroke-width="52"
  />
  <circle
    cx="256"
    cy="256"
    r="138"
    fill="none"
    stroke="#fff"
    stroke-width="52"
    stroke-linecap="round"
    stroke-dasharray="624 867"
    transform="rotate(-90 256 256)"
  />
  <circle cx="256" cy="256" r="36" fill="#fff" />
</svg>
