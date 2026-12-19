import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.coastercraft.studio',
  appName: 'CoasterCraft 3D',
  webDir: 'dist',
  backgroundColor: '#020617',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#020617',
  },
  android: {
    backgroundColor: '#020617',
  },
};

export default config;
