import type { ExpoConfig } from 'expo/config';

const APP_VERSION = '1.0.0';
const CN_IOS_BUILD_NUMBER = '63';
const GLOBAL_IOS_BUILD_NUMBER = '12';

const isGlobal = process.env.EXPO_PUBLIC_APP_EDITION?.trim().toLowerCase() === 'global';

const rawAssociatedDomains = process.env.EXPO_PUBLIC_ASSOCIATED_DOMAINS;
const parsedAssociatedDomains = rawAssociatedDomains
  ? rawAssociatedDomains
      .split(',')
      .map((item: string) => item.trim())
      .filter(Boolean)
  : [];
const associatedDomains =
  parsedAssociatedDomains.length > 0
    ? parsedAssociatedDomains
    : isGlobal
      ? ['applinks:starmiro.omnimux.ai']
      : undefined;

const rawWeChatAppId = process.env.EXPO_PUBLIC_WECHAT_APP_ID?.trim() ?? '';
const weChatAppId =
  !isGlobal && /^wx[0-9a-fA-F]{16}$/.test(rawWeChatAppId) ? rawWeChatAppId : null;

const rawGoogleIosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim() ?? '';
const googleIosUrlScheme =
  isGlobal && /^com\.googleusercontent\.apps\.[A-Za-z0-9._-]+$/.test(rawGoogleIosUrlScheme)
    ? rawGoogleIosUrlScheme
    : null;

const webOrigin =
  process.env.EXPO_PUBLIC_WEB_ORIGIN?.trim() ||
  (isGlobal ? 'https://starmiro.omnimux.ai' : 'https://app.omnimux.ai');

const iosBundleIdentifier = isGlobal
  ? process.env.EXPO_PUBLIC_IOS_BUNDLE_ID?.trim() || 'com.starmiro.app'
  : 'app.xingjingpai';

const androidPackage = isGlobal
  ? process.env.EXPO_PUBLIC_ANDROID_PACKAGE?.trim() || 'com.starmiro.app'
  : 'app.xingjingpai';

const appScheme = isGlobal ? 'starmiro' : 'xingjingpai';

const photosPermission = isGlobal
  ? 'Select your portrait photos and reference videos for styling and video remake.'
  : '用于选取本人形象照片与爆款参考视频';
const cameraPermission = isGlobal
  ? 'Take front, half-body, and full-body portrait photos for your looks.'
  : '用于拍摄本人正脸、半身与全身定妆照片';
const savePhotosPermission = isGlobal
  ? 'Save your generated portraits and videos to your photo library.'
  : '用于保存生成的定妆照与视频至系统相册';

const cnQuerySchemes = [
  'itms-beta',
  'weixin',
  'weixinULAPI',
  'weixinURLParamsAPI',
  'xhsdiscover',
  'snssdk1128',
  'mqq',
  'lark',
];

const globalQuerySchemes = ['itms-beta', 'tiktok', 'instagram', 'whatsapp', 'twitter'];

const globalUrlTypes = [
  {
    CFBundleTypeRole: 'Editor',
    CFBundleURLName: iosBundleIdentifier,
    CFBundleURLSchemes: [appScheme, iosBundleIdentifier],
  },
  ...(googleIosUrlScheme
    ? [
        {
          CFBundleTypeRole: 'Editor',
          CFBundleURLName: 'google-oauth',
          CFBundleURLSchemes: [googleIosUrlScheme],
        },
      ]
    : []),
];

const cnUrlTypes = weChatAppId
  ? [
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
    ]
  : [];

const urlTypes = isGlobal ? globalUrlTypes : cnUrlTypes;

const config: ExpoConfig = {
  name: isGlobal ? 'Starmiro' : '创造她',
  slug: isGlobal ? 'starmiro' : 'xingjingpai',
  version: APP_VERSION,
  orientation: 'portrait',
  scheme: appScheme,
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#09090B',
  locales: isGlobal
    ? {
        en: './locales/en.json',
        'zh-Hans': './locales/global-zh-Hans.json',
      }
    : {
        'zh-Hans': './locales/zh-Hans.json',
      },
  ios: {
    supportsTablet: false,
    bundleIdentifier: iosBundleIdentifier,
    buildNumber: isGlobal ? GLOBAL_IOS_BUILD_NUMBER : CN_IOS_BUILD_NUMBER,
    entitlements: {
      'com.apple.developer.applesignin': ['Default'],
    },
    ...(associatedDomains ? { associatedDomains } : {}),
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          NSPrivacyAccessedAPITypeReasons: ['C617.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
          NSPrivacyAccessedAPITypeReasons: ['E174.1'],
        },
      ],
    },
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      CFBundleAllowMixedLocalizations: true,
      CFBundleLocalizations: isGlobal ? ['en', 'zh-Hans'] : ['zh-Hans'],
      LSApplicationQueriesSchemes: isGlobal ? globalQuerySchemes : cnQuerySchemes,
      ...(urlTypes.length > 0 ? { CFBundleURLTypes: urlTypes } : {}),
      NSPhotoLibraryUsageDescription: photosPermission,
      NSCameraUsageDescription: cameraPermission,
      NSPhotoLibraryAddUsageDescription: savePhotosPermission,
    },
  },
  android: {
    package: androidPackage,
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
    name: isGlobal ? 'Starmiro' : '创造她',
    shortName: isGlobal ? 'Starmiro' : '创造她',
    backgroundColor: '#09090B',
    themeColor: '#09090B',
    lang: isGlobal ? 'en' : 'zh-CN',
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
        photosPermission,
        cameraPermission,
      },
    ],
    [
      'expo-media-library',
      {
        photosPermission: savePhotosPermission,
        savePhotosPermission,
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
    './scripts/expo/with-dark-splash.cjs',
    ['./scripts/expo/with-wechat-opensdk.cjs', { enabled: !isGlobal }],
  ],
  experiments: {
    typedRoutes: true,
  },
};

export default config;
