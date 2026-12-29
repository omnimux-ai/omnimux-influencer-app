Pod::Spec.new do |s|
  s.name           = 'StarmiroVideoNormalizer'
  s.version        = '1.0.0'
  s.summary        = 'Lightweight AVFoundation MP4 normalizer for Starmiro iOS reference videos'
  s.description    = 'Inspects ISOBMFF containers and normalizes QuickTime edit lists, non-url data references, extra tracks, and fragmented MP4s into Gateway-compliant H.264/AAC MP4 files.'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Starmiro'
  s.homepage       = 'https://github.com/omnimux-ai/omnimux-influencer-app'
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/omnimux-ai/omnimux-influencer-app.git', :tag => s.version.to_s }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreMedia', 'CoreVideo', 'AudioToolbox', 'Network'
  s.source_files = '**/*.{h,m,mm,swift}'
end
