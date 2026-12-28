import type { ExpoConfig } from 'expo/config';

const rawAssociatedDomains = process.env.EXPO_PUBLIC_ASSOCIATED_DOMAINS;
const parsedAssociatedDomains = rawAssociatedDomains
  ? rawAssociatedDomains
      .split(',')
      .map((item: string) => item.trim())
      .filter(Boolean)
  : [];
const associatedDomains = parsedAssociatedDomains.length > 0 ? parsedAssociatedDomains : undefined;

const rawWeChatAppId = process.env.EXPO_PUBLIC_WECHAT_APP_ID?.trim() ?? '';
const weChatAppId = /^wx[0-9a-fA-F]{16}$/.test(rawWeChatAppId) ? rawWeChatAppId : null;
const webOrigin = process.env.EXPO_PUBLIC_WEB_ORIGIN?.trim() || 'https://app.omnimux.ai';

const config: ExpoConfig = {
  name: '星镜拍',
  slug: 'xingjingpai',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'xingjingpai',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#09090B',
  locales: {
    en: './locales/en.json',
    'zh-Hans': './locales/zh-Hans.json',
  },
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'app.xingjingpai',
    buildNumber: '42',
    entitlements: {
      'com.apple.developer.applesignin': ['Default'],
    },
    ...(associatedDomains ? { associatedDomains } : {}),
    infoPlist: {
      CFBundleAllowMixedLocalizations: true,
      CFBundleLocalizations: ['zh-Hans', 'en'],
      ITSAppUsesNonExemptEncryption: false,
      LSApplicationQueriesSchemes: [
        'itms-beta',
        'weixin',
        'weixinULAPI',
        'weixinURLParamsAPI',
        'xhsdiscover',
        'snssdk1128',
        'mqq',
        'lark',
      ],
      ...(weChatAppId
        ? {
            CFBundleURLTypes: [
              {
                CFBundleTypeRole: 'Editor',
                CFBundleURLName: 'app.xingjingpai',
                CFBundleURLSchemes: ['xingjingpai', 'app.xingjingpai'],
              },
              {
                CFBundleTypeRole: 'Editor',
                CFBundleURLName: 'weixin',
                CFBundleURLSchemes: [weChatAppId],
              },
            ],
          }
        : {}),
      NSPhotoLibraryUsageDescription: '用于选取本人形象照片与爆款参考视频',
      NSCameraUsageDescription: '用于拍摄本人正脸、半身与全身定妆照片',
      NSPhotoLibraryAddUsageDescription: '用于保存生成的定妆照与视频至系统相册',
    },
  },
  android: {
    package: 'app.xingjingpai',
    backgroundColor: '#09090B',
    adaptiveIcon: {
      backgroundColor: '#000000',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
    name: '星镜拍',
    shortName: '星镜拍',
    backgroundColor: '#09090B',
    themeColor: '#09090B',
    lang: 'zh-CN',
  },
  plugins: [
    [
      'expo-router',
      {
        origin: webOrigin,
      },
    ],
    'expo-image',
    'expo-video',
    [
      'expo-image-picker',
      {
        photosPermission: '用于选取本人形象照片与爆款参考视频',
        cameraPermission: '用于拍摄本人正脸、半身与全身定妆照片',
      },
    ],
    [
      'expo-media-library',
      {
        photosPermission: '用于保存生成的定妆照与视频至系统相册',
        savePhotosPermission: '用于保存生成的定妆照与视频至系统相册',
        isAccessMediaLocationEnabled: false,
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
