'use strict';

const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const OPTIONAL_PEER_STUB = path.resolve(__dirname, 'scripts/metro/optional-peer-absent.cjs');
const EDITION_ABSENT_STUB = path.resolve(__dirname, 'scripts/metro/edition-absent.cjs');
const DISABLED_OPTIONAL_PEERS = [
  'react-native-reanimated',
  'react-native-worklets',
];
// Product analytics ships in the global (Starmiro) edition only; the cn build
// never executes the PostHog client, so keep the SDK out of its bundle too.
const IS_GLOBAL_EDITION = (process.env.EXPO_PUBLIC_APP_EDITION ?? '').trim().toLowerCase() === 'global';

function isDisabledOptionalPeer(moduleName) {
  return DISABLED_OPTIONAL_PEERS.some(
    (pkg) => moduleName === pkg || moduleName.startsWith(`${pkg}/`),
  );
}

function isGlobalOnlyModule(moduleName) {
  return moduleName === 'posthog-react-native' || moduleName.startsWith('posthog-react-native/');
}

const defaultGetTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (entryPoints, options, getDependenciesOf) => {
  const base = defaultGetTransformOptions
    ? await defaultGetTransformOptions(entryPoints, options, getDependenciesOf)
    : { transform: {} };
  return {
    ...base,
    transform: {
      ...base.transform,
      experimentalImportSupport: true,
      inlineRequires: true,
    },
  };
};

const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (isDisabledOptionalPeer(moduleName)) {
    return {
      filePath: OPTIONAL_PEER_STUB,
      type: 'sourceFile',
    };
  }
  if (!IS_GLOBAL_EDITION && isGlobalOnlyModule(moduleName)) {
    return {
      filePath: EDITION_ABSENT_STUB,
      type: 'sourceFile',
    };
  }
  if (upstreamResolveRequest) {
    return upstreamResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
