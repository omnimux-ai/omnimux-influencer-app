Pod::Spec.new do |s|
  s.name           = 'StarmiroAppleAuth'
  s.version        = '1.0.0'
  s.summary        = 'Lightweight Sign in with Apple bridge for Starmiro iOS'
  s.description    = 'Exposes ASAuthorizationAppleIDProvider sign-in with SHA-256 nonce binding and explicit cancellation handling.'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Starmiro'
  s.homepage       = 'https://github.com/omnimux-ai/omnimux-influencer-app'
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/omnimux-ai/omnimux-influencer-app.git', :tag => s.version.to_s }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AuthenticationServices', 'UIKit'
  s.source_files = '**/*.{h,m,mm,swift}'
end
