Pod::Spec.new do |s|
  s.name           = 'StarmiroStoreKit'
  s.version        = '1.0.0'
  s.summary        = 'Lightweight StoreKit 2 IAP bridge for Starmiro iOS'
  s.description    = 'Exposes StoreKit 2 product loading, purchases bound to appAccountToken, finish-after-verify, restore, and transaction updates.'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Starmiro'
  s.homepage       = 'https://github.com/omnimux-ai/omnimux-influencer-app'
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/omnimux-ai/omnimux-influencer-app.git', :tag => s.version.to_s }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit'
  s.source_files = '**/*.{h,m,mm,swift}'
end
