'use strict';

const { createRunOncePlugin, withPodfileProperties } = require('expo/config-plugins');

/**
 * Writes `starmiro.enableWeChatOpenSdk` into iOS `Podfile.properties.json` during
 * `expo prebuild` so `StarmiroWeChatAuth.podspec` links official `WechatOpenSDK-XCFramework`
 * only for CN builds and keeps Global builds free of WeChat binaries.
 */
function withWeChatOpenSdk(config, props) {
  const enabled = props?.enabled !== false;
  return withPodfileProperties(config, (modConfig) => {
    modConfig.modResults['starmiro.enableWeChatOpenSdk'] = enabled ? 'true' : 'false';
    return modConfig;
  });
}

module.exports = createRunOncePlugin(withWeChatOpenSdk, 'starmiro-wechat-opensdk', '1.0.0');
