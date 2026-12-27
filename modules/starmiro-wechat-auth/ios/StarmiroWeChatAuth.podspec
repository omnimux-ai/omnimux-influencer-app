Pod::Spec.new do |s|
  s.name           = 'StarmiroWeChatAuth'
  s.version        = '1.0.0'
  s.summary        = 'Lightweight WeChat OpenSDK auth bridge for Starmiro iOS'
  s.description    = 'Conditionally links WechatOpenSDK when provided by the native iOS build and handles OpenSDK auth callbacks.'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Starmiro'
  s.homepage       = 'https://github.com/omnimux-ai/omnimux-influencer-app'
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/omnimux-ai/omnimux-influencer-app.git', :tag => s.version.to_s }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit'
  s.source_files = '**/*.{h,m,mm,swift}'
end
