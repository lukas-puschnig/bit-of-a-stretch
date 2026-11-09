import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.lukaspuschnig.bitofastretch',
  appName: 'Bit of a Stretch',
  webDir: 'dist',
  backgroundColor: '#0b0d12',
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon',
      iconColor: '#f43f5e',
    },
    SystemBars: {
      initialViewportFitValueHint: 'cover',
    },
  },
}

export default config
