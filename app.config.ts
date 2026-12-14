import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'OmniMux Influencer',
  slug: 'omnimux-influencer',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'omnimux-influencer',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#09090B',
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'ai.omnimux.influencer',
    infoPlist: {
      NSPhotoLibraryUsageDescription: '用于选取角色参考图、商品图与参考视频',
      NSCameraUsageDescription: '用于拍摄角色参考或商品素材',
      NSPhotoLibraryAddUsageDescription: '用于保存生成的角色图与视频至系统相册',
    },
  },
  android: {
    package: 'ai.omnimux.influencer',
    backgroundColor: '#09090B',
    adaptiveIcon: {
      backgroundColor: '#09090B',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-image',
    'expo-video',
    [
      'expo-image-picker',
      {
        photosPermission: '用于选取角色参考图、商品图与参考视频',
        cameraPermission: '用于拍摄角色参考或商品素材',
      },
    ],
    [
      'expo-secure-store',
      {
        configureAndroidBackup: false,
      },
    ],
    'expo-web-browser',
  ],
  experiments: {
    typedRoutes: true,
  },
};

export default config;
