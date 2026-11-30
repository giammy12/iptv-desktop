import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.iptv.desktop.player',
  appName: 'IPTV Desktop',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#090b10',
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#090b10',
  },
  plugins: {
    CapacitorHttp: {
      enabled: false,
    },
  },
}

export default config
