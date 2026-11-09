import { svelte } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  // The Android app loads the build from its own files: relative paths, no service worker.
  const android = mode === 'android'
  // GitHub Pages serves the app from /<repo>/, the workflow passes it via BASE_PATH.
  const base = android ? './' : (process.env.BASE_PATH ?? '/')

  return {
    base,
    build: {
      // Notices of all bundled dependencies, linked from the settings page.
      license: { fileName: 'third-party-licenses.md' },
    },
    plugins: [
      tailwindcss(),
      svelte(),
      !android &&
        VitePWA({
          registerType: 'autoUpdate',
          includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
          manifest: {
            name: 'Bit of a Stretch',
            short_name: 'Stretch',
            id: base,
            start_url: base,
            scope: base,
            description: 'Dehnroutinen mit Timer und Workout-Tracking',
            lang: 'de',
            theme_color: '#0b0d12',
            background_color: '#0b0d12',
            display: 'standalone',
            orientation: 'any',
            icons: [
              { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
              {
                src: 'pwa-maskable-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable',
              },
            ],
          },
          injectRegister: 'auto',
          workbox: {
            // Unique cache names so a second PWA on the same origin cannot collide.
            cacheId: 'bit-of-a-stretch-v2',
            cleanupOutdatedCaches: true,
            globPatterns: ['**/*.{js,css,html,svg,png,webp,jpg,woff2}'],
            // Opens the app when a rest timer notification is tapped.
            importScripts: ['notification-click.js'],
          },
        }),
    ],
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  }
})
