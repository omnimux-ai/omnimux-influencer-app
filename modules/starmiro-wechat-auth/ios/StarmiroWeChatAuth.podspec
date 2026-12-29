require 'json'

podfile_properties = JSON.parse(File.read("#{Pod::Config.instance.installation_root}/Podfile.properties.json")) rescue {}
property_override = podfile_properties['starmiro.enableWeChatOpenSdk']
enable_wechat_sdk =
  if property_override.nil?
    ENV['EXPO_PUBLIC_APP_EDITION'].to_s.strip.downcase != 'global'
  else
    property_override == 'true'
  end

Pod::Spec.new do |s|
  s.name           = 'StarmiroWeChatAuth'
  s.version        = '1.0.0'
  s.summary        = 'Lightweight WeChat OpenSDK auth bridge for Starmiro iOS'
  s.description    = 'Conditionally links official WechatOpenSDK-XCFramework for CN iOS builds and handles OpenSDK auth callbacks.'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Starmiro'
  s.homepage       = 'https://github.com/omnimux-ai/omnimux-influencer-app'
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/omnimux-ai/omnimux-influencer-app.git', :tag => s.version.to_s }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'WechatOpenSDK-XCFramework', '~> 2.1.0' if enable_wechat_sdk
  s.frameworks = 'UIKit'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
  s.source_files = '**/*.{h,m,mm,swift}'
end
