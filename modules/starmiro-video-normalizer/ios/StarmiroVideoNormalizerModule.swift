import AudioToolbox
import AVFoundation
import CoreMedia
import CoreVideo
import ExpoModulesCore
import Foundation
import Network

private final class NetworkCostMonitor: @unchecked Sendable {
  static let shared = NetworkCostMonitor()

  private let monitor = NWPathMonitor()
  private let queue = DispatchQueue(label: "com.starmiro.network.monitor", qos: .utility)
  private let lock = NSLock()
  private var started = false
  private var latestStatus: [String: Any] = [
    "isExpensive": false,
    "isConstrained": false,
    "isWifi": false,
    "isSatisfied": true,
  ]

  private init() {}

  func ensureStarted() {
    lock.lock()
    if started {
      lock.unlock()
      return
    }
    started = true
    lock.unlock()
    monitor.pathUpdateHandler = { [weak self] path in
      guard let self else { return }
      let snapshot: [String: Any] = [
        "isExpensive": path.isExpensive,
        "isConstrained": path.isConstrained,
        "isWifi": path.usesInterfaceType(.wifi),
        "isSatisfied": path.status == .satisfied,
      ]
      self.lock.lock()
      self.latestStatus = snapshot
      self.lock.unlock()
    }
    monitor.start(queue: queue)
  }

  func currentStatus() -> [String: Any] {
    ensureStarted()
    lock.lock()
    let snapshot = latestStatus
    lock.unlock()
    return snapshot
  }
}

private final class ActiveNormalizationRegistry: @unchecked Sendable {
  static let shared = ActiveNormalizationRegistry()

  private let lock = NSLock()
  private var handlers: [String: () -> Void] = [:]

  private init() {}

  func register(key: String, cancel: @escaping () -> Void) {
    lock.lock()
    handlers[key] = cancel
    lock.unlock()
  }

  func unregister(key: String) {
    lock.lock()
    handlers.removeValue(forKey: key)
    lock.unlock()
  }

  func cancel(key: String?) -> Bool {
    lock.lock()
    let targets: [() -> Void]
    if let key, !key.isEmpty {
      if let handler = handlers.removeValue(forKey: key) {
        targets = [handler]
      } else {
        targets = []
      }
    } else {
      targets = Array(handlers.values)
      handlers.removeAll()
    }
    lock.unlock()
    for handler in targets {
      handler()
    }
    return !targets.isEmpty
  }
}

internal final class NormalizationCancelToken: @unchecked Sendable {
  private let lock = NSLock()
  private var cancelled = false
  private var onCancel: (() -> Void)?

  var isCancelled: Bool {
    lock.lock()
    let value = cancelled
    lock.unlock()
    return value
  }

  func setHandler(_ handler: (() -> Void)?) {
    var shouldInvokeNow = false
    lock.lock()
    onCancel = handler
    if cancelled && handler != nil {
      shouldInvokeNow = true
    }
    lock.unlock()
    if shouldInvokeNow {
      handler?()
    }
  }

  func cancel() {
    var handler: (() -> Void)?
    lock.lock()
    if !cancelled {
      cancelled = true
      handler = onCancel
    }
    lock.unlock()
    handler?()
  }
}

private final class ProgressThrottle: @unchecked Sendable {
  private let lock = NSLock()
  private let uri: String
  private let minIntervalSec: CFAbsoluteTime
  private let emitBlock: ([String: Any]) -> Void
  private var lastEmitTime: CFAbsoluteTime = 0
  private var lastPhase: String = ""

  init(uri: String, minIntervalSec: CFAbsoluteTime = 0.25, emit: @escaping ([String: Any]) -> Void) {
    self.uri = uri
    self.minIntervalSec = minIntervalSec
    self.emitBlock = emit
  }

  func emit(phase: String, progress: Double) {
    let clamped = min(1.0, max(0.0, progress.isFinite ? progress : 0.0))
    let now = CFAbsoluteTimeGetCurrent()
    var shouldEmit = false
    lock.lock()
    if phase != lastPhase || clamped >= 1.0 || now - lastEmitTime >= minIntervalSec {
      lastPhase = phase
      lastEmitTime = now
      shouldEmit = true
    }
    lock.unlock()
    if shouldEmit {
      emitBlock([
        "uri": uri,
        "phase": phase,
        "progress": clamped,
      ])
    }
  }
}

public final class StarmiroVideoNormalizerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StarmiroVideoNormalizer")
    Events("onNormalizationProgress")

    Function("isAvailable") { () -> Bool in
      if #available(iOS 15.0, *) {
        return true
      }
      return false
    }

    Function("getNetworkCostStatus") { () -> [String: Any] in
      NetworkCostMonitor.shared.currentStatus()
    }

    OnCreate {
      NetworkCostMonitor.shared.ensureStarted()
    }

    AsyncFunction("inspectVideo") { (localUri: String) async throws -> [String: Any] in
      let url = try StarmiroVideoNormalizerCore.resolveLocalFileURL(localUri)
      return try await StarmiroVideoNormalizerCore.inspectVideo(url: url)
    }

    AsyncFunction("normalizeVideo") { (localUri: String, force: Bool) async throws -> [String: Any] in
      let url = try StarmiroVideoNormalizerCore.resolveLocalFileURL(localUri)
      let key = url.path
      let cancelToken = NormalizationCancelToken()
      let throttle = ProgressThrottle(uri: localUri) { [weak self] payload in
        self?.sendEvent("onNormalizationProgress", payload)
      }
      ActiveNormalizationRegistry.shared.register(key: key) {
        cancelToken.cancel()
      }
      defer {
        ActiveNormalizationRegistry.shared.unregister(key: key)
      }
      return try await StarmiroVideoNormalizerCore.normalizeVideo(
        url: url,
        force: force,
        onProgress: { phase, progress in
          throttle.emit(phase: phase, progress: progress)
        },
        cancelToken: cancelToken
      )
    }

    AsyncFunction("cancelNormalization") { (localUri: String?) async -> Bool in
      guard let raw = localUri?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
        return ActiveNormalizationRegistry.shared.cancel(key: nil)
      }
      if let resolved = try? StarmiroVideoNormalizerCore.resolveLocalFileURL(raw) {
        return ActiveNormalizationRegistry.shared.cancel(key: resolved.path)
      }
      return ActiveNormalizationRegistry.shared.cancel(key: raw)
    }
  }
}

internal enum StarmiroVideoNormalizerCore {
  static let maxVideoBytes: Int64 = 200 * 1024 * 1024
  static let minDimension = 300
  static let maxDimension = 6000
  static let minPixels = 407_696
  static let maxPixels = 8_295_044
  static let minFps = 24.0
  static let maxFps = 60.0
  static let maxBoxDepth = 8
  static let maxBoxCount = 4096
  static let maxElstMediaTime: Int64 = 1_000_000_000
  static let unityFixedRate: UInt32 = 65536
  static let cacheDirName = "starmiro-normalized-videos"
  static let maxCachedFiles = 12
  static let maxCachedAgeSec: TimeInterval = 24 * 60 * 60
  static let targetSampleRate: Double = 44100
  static let targetChannels = 2

  struct BoxInspection {
    let compliant: Bool
    let reason: String
    let videoTrackCount: Int
    let audioTrackCount: Int
    let otherTrackCount: Int
    let estimatedFps: Double
  }

  struct MediaTrackFacts {
    let width: Int
    let height: Int
    let displayWidth: Int
    let displayHeight: Int
    let durationSec: Double
    let fps: Double
    let videoCodec: FourCharCode
    let audioCodec: FourCharCode?
    let hasAudio: Bool
    let sarIsSquareOrMissing: Bool
    let videoOrigin: CMTime
    let audioOrigin: CMTime?
    let sizeBytes: Int64
  }

  static func resolveLocalFileURL(_ raw: String) throws -> URL {
    let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else {
      throw makeError(code: 1, message: "参考视频路径为空")
    }
    let url: URL
    if trimmed.lowercased().hasPrefix("file://") {
      if let parsed = URL(string: trimmed), parsed.isFileURL {
        url = parsed
      } else {
        var rawPath = String(trimmed.dropFirst("file://".count))
        if rawPath.lowercased().hasPrefix("localhost/") {
          rawPath = String(rawPath.dropFirst("localhost".count))
        }
        let decodedPath = rawPath.removingPercentEncoding ?? rawPath
        guard decodedPath.hasPrefix("/") else {
          throw makeError(code: 2, message: "参考视频本地地址无效")
        }
        url = URL(fileURLWithPath: decodedPath)
      }
    } else if trimmed.hasPrefix("/") {
      url = URL(fileURLWithPath: trimmed)
    } else {
      throw makeError(code: 3, message: "仅支持本地视频文件归一化")
    }
    guard FileManager.default.fileExists(atPath: url.path) else {
      throw makeError(code: 4, message: "参考视频文件不存在，请重新选取")
    }
    return url
  }

  private static func makeError(code: Int, message: String) -> NSError {
    NSError(
      domain: "StarmiroVideoNormalizer",
      code: code,
      userInfo: [NSLocalizedDescriptionKey: message]
    )
  }

  private static func formatFailureDetail(_ stage: String, error: Error? = nil) -> String {
    guard let err = error as NSError? else {
      return stage
    }
    return "\(stage):\(err.domain)/\(err.code)"
  }

  static func inspectIsoBmffBoxes(url: URL) -> BoxInspection {
    let accessed = url.startAccessingSecurityScopedResource()
    defer {
      if accessed {
        url.stopAccessingSecurityScopedResource()
      }
    }
    guard let data = try? Data(contentsOf: url, options: .mappedIfSafe) else {
      return BoxInspection(
        compliant: false,
        reason: "unreadable",
        videoTrackCount: 0,
        audioTrackCount: 0,
        otherTrackCount: 0,
        estimatedFps: 0
      )
    }
    let size = data.count
    if size < 12 {
      return BoxInspection(
        compliant: false,
        reason: "too_small",
        videoTrackCount: 0,
        audioTrackCount: 0,
        otherTrackCount: 0,
        estimatedFps: 0
      )
    }

    var boxCount = 0
    var videoTrackCount = 0
    var audioTrackCount = 0
    var otherTrackCount = 0
    var firstError: String?

    var trackHandlers: [String] = []
    var trackTimescales: [UInt32] = []
    var trackSampleCounts: [UInt64] = []
    var trackTotalDurations: [UInt64] = []

    func readU32(_ offset: Int) -> UInt32 {
      UInt32(data[offset]) << 24 |
        UInt32(data[offset + 1]) << 16 |
        UInt32(data[offset + 2]) << 8 |
        UInt32(data[offset + 3])
    }

    func readU64(_ offset: Int) -> UInt64 {
      UInt64(readU32(offset)) << 32 | UInt64(readU32(offset + 4))
    }

    func readFourCC(_ offset: Int) -> String {
      String(bytes: data[offset..<(offset + 4)], encoding: .isoLatin1) ?? ""
    }

    func walk(start: Int, end: Int, depth: Int, trackIndex: Int?) {
      if firstError != nil { return }
      if depth > maxBoxDepth || end > size {
        firstError = "depth_or_count_limit"
        return
      }
      var pos = start
      while pos < end {
        if firstError != nil { return }
        boxCount += 1
        if boxCount > maxBoxCount {
          firstError = "depth_or_count_limit"
          return
        }
        if end - pos < 8 {
          firstError = "invalid_box"
          return
        }
        var length = Int(readU32(pos))
        let btype = readFourCC(pos + 4)
        var headerSize = 8
        if length == 1 {
          if end - pos < 16 {
            firstError = "invalid_box"
            return
          }
          let ext = readU64(pos + 8)
          if ext > UInt64(end - pos) || ext > UInt64(Int.max) {
            firstError = "invalid_box"
            return
          }
          length = Int(ext)
          headerSize = 16
        } else if length == 0 {
          length = end - pos
        }
        if length < headerSize || length > end - pos {
          firstError = "invalid_box"
          return
        }

        let body = pos + headerSize
        let bodyLen = length - headerSize

        switch btype {
        case "moof", "mvex":
          firstError = "fragmented"
          return
        case "moov", "trak", "edts", "mdia", "minf", "dinf", "stbl":
          if btype == "trak" && depth == 1 {
            let idx = trackHandlers.count
            trackHandlers.append("")
            trackTimescales.append(0)
            trackSampleCounts.append(0)
            trackTotalDurations.append(0)
            walk(start: body, end: pos + length, depth: depth + 1, trackIndex: idx)
          } else {
            walk(start: body, end: pos + length, depth: depth + 1, trackIndex: trackIndex)
          }
        case "hdlr":
          if depth == 3, let idx = trackIndex {
            if bodyLen >= 12 {
              let handler = readFourCC(body + 8)
              trackHandlers[idx] = handler
              if handler == "vide" {
                videoTrackCount += 1
              } else if handler == "soun" {
                audioTrackCount += 1
              } else {
                otherTrackCount += 1
              }
            } else {
              otherTrackCount += 1
            }
          }
        case "mdhd":
          if depth == 3, let idx = trackIndex, bodyLen >= 20 {
            let version = data[body]
            if version == 0 {
              trackTimescales[idx] = readU32(body + 12)
            } else if version == 1 && bodyLen >= 28 {
              trackTimescales[idx] = readU32(body + 20)
            }
          }
        case "stts":
          if depth == 5, let idx = trackIndex, bodyLen >= 8 {
            let entryCount = Int(readU32(body + 4))
            let maxEntries = (bodyLen - 8) / 8
            let count = min(entryCount, maxEntries)
            var samples: UInt64 = 0
            var duration: UInt64 = 0
            for i in 0..<count {
              let entryOffset = body + 8 + i * 8
              let sc = UInt64(readU32(entryOffset))
              let sd = UInt64(readU32(entryOffset + 4))
              samples &+= sc
              duration &+= sc &* sd
            }
            trackSampleCounts[idx] = samples
            trackTotalDurations[idx] = duration
          }
        case "dref":
          if bodyLen != 20 {
            firstError = "dref_non_url"
            return
          }
          if readU32(body) != 0 ||
            readU32(body + 4) != 1 ||
            readU32(body + 8) != 12 ||
            readFourCC(body + 12) != "url " ||
            readU32(body + 16) != 1 {
            firstError = "dref_non_url"
            return
          }
        case "elst":
          if bodyLen < 8 {
            firstError = "elst_invalid"
            return
          }
          let version = data[body]
          if data[body + 1] != 0 || data[body + 2] != 0 || data[body + 3] != 0 {
            firstError = "elst_invalid"
            return
          }
          let entryCount = readU32(body + 4)
          if entryCount != 1 {
            firstError = "elst_multi_entry"
            return
          }
          let mediaTime: Int64
          if version == 0 && bodyLen == 20 {
            mediaTime = Int64(Int32(bitPattern: readU32(body + 12)))
          } else if version == 1 && bodyLen == 28 {
            mediaTime = Int64(bitPattern: readU64(body + 16))
          } else {
            firstError = "elst_invalid"
            return
          }
          if mediaTime < 0 {
            firstError = "elst_negative_media_time"
            return
          }
          if mediaTime > maxElstMediaTime {
            firstError = "elst_invalid"
            return
          }
          if readU32(body + bodyLen - 4) != unityFixedRate {
            firstError = "elst_unsupported_rate"
            return
          }
        default:
          break
        }
        pos += length
      }
    }

    walk(start: 0, end: size, depth: 0, trackIndex: nil)

    var estimatedFps = 0.0
    if let videIdx = trackHandlers.firstIndex(of: "vide") {
      let ts = Double(trackTimescales[videIdx])
      let sc = Double(trackSampleCounts[videIdx])
      let dur = Double(trackTotalDurations[videIdx])
      if ts > 0 && sc > 0 && dur > 0 {
        let candidate = (sc * ts) / dur
        if candidate.isFinite && candidate > 0 {
          estimatedFps = candidate
        }
      }
    }

    if let err = firstError {
      return BoxInspection(
        compliant: false,
        reason: err,
        videoTrackCount: videoTrackCount,
        audioTrackCount: audioTrackCount,
        otherTrackCount: otherTrackCount,
        estimatedFps: estimatedFps
      )
    }

    if videoTrackCount != 1 || audioTrackCount > 1 || otherTrackCount > 0 {
      return BoxInspection(
        compliant: false,
        reason: "unsupported_tracks",
        videoTrackCount: videoTrackCount,
        audioTrackCount: audioTrackCount,
        otherTrackCount: otherTrackCount,
        estimatedFps: estimatedFps
      )
    }

    if estimatedFps > 0 && (estimatedFps < minFps || estimatedFps > maxFps) {
      return BoxInspection(
        compliant: false,
        reason: "fps_out_of_range",
        videoTrackCount: videoTrackCount,
        audioTrackCount: audioTrackCount,
        otherTrackCount: otherTrackCount,
        estimatedFps: estimatedFps
      )
    }

    return BoxInspection(
      compliant: true,
      reason: "ok",
      videoTrackCount: videoTrackCount,
      audioTrackCount: audioTrackCount,
      otherTrackCount: otherTrackCount,
      estimatedFps: estimatedFps
    )
  }

  static func readTrackFacts(url: URL) async throws -> MediaTrackFacts {
    guard #available(iOS 15.0, *) else {
      throw makeError(code: 1, message: "当前系统版本不支持视频格式处理")
    }
    let accessed = url.startAccessingSecurityScopedResource()
    defer {
      if accessed {
        url.stopAccessingSecurityScopedResource()
      }
    }
    let attrs = try FileManager.default.attributesOfItem(atPath: url.path)
    let sizeBytes = (attrs[.size] as? NSNumber)?.int64Value ?? 0
    guard sizeBytes > 0 && sizeBytes <= maxVideoBytes else {
      throw makeError(code: 5, message: "视频文件为空或超过 200 MB 上限")
    }

    let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    let loadedData: (tracks: [AVAssetTrack], assetDuration: CMTime)
    do {
      loadedData = try await withThrowingTaskGroup(of: (tracks: [AVAssetTrack], assetDuration: CMTime).self) { group in
        group.addTask {
          let (tracks, duration) = try await asset.load(.tracks, .duration)
          return (tracks, duration)
        }
        group.addTask {
          try await Task.sleep(nanoseconds: 15_000_000_000)
          asset.cancelLoading()
          throw makeError(code: 6, message: "读取参考视频超时，请确认视频已下载至本地后重试")
        }
        guard let first = try await group.next() else {
          throw makeError(code: 6, message: "读取参考视频超时，请确认视频已下载至本地后重试")
        }
        group.cancelAll()
        return first
      }
    } catch let nsErr as NSError {
      if nsErr.domain == "StarmiroVideoNormalizer" {
        throw nsErr
      }
      throw makeError(
        code: 6,
        message: "无法解析参考视频画面（\(formatFailureDetail("tracks_load", error: nsErr))），请尝试重新导出 MP4 后重试"
      )
    }

    guard let videoTrack = loadedData.tracks.first(where: { $0.mediaType == .video }) else {
      throw makeError(code: 6, message: "未检测到有效视频画面")
    }

    let (naturalSize, preferredTransform, videoTimeRange, nominalFpsRaw, videoFormatDescs, videoSegments) = try await videoTrack.load(
      .naturalSize,
      .preferredTransform,
      .timeRange,
      .nominalFrameRate,
      .formatDescriptions,
      .segments
    )
    let naturalW = max(0, Int(abs(naturalSize.width).rounded()))
    let naturalH = max(0, Int(abs(naturalSize.height).rounded()))
    let transformed = naturalSize.applying(preferredTransform)
    let displayW = max(0, Int(abs(transformed.width).rounded()))
    let displayH = max(0, Int(abs(transformed.height).rounded()))

    let rawDuration = CMTimeGetSeconds(videoTimeRange.duration)
    let assetDuration = CMTimeGetSeconds(loadedData.assetDuration)
    let durationSec = rawDuration.isFinite && rawDuration > 0
      ? rawDuration
      : (assetDuration.isFinite && assetDuration > 0 ? assetDuration : 0)

    let nominalFps = Double(nominalFpsRaw)
    let fps = nominalFps.isFinite && nominalFps > 0 ? nominalFps : 0

    var videoCodec: FourCharCode = 0
    var sarIsSquareOrMissing = true
    if let desc = videoFormatDescs.first {
      let fd = desc as CMFormatDescription
      videoCodec = CMFormatDescriptionGetMediaSubType(fd)
      if let exts = CMFormatDescriptionGetExtensions(fd) as? [String: Any],
         let pasp = exts[kCMFormatDescriptionExtension_PixelAspectRatio as String] as? [String: Any] {
        let h = (pasp[kCMFormatDescriptionKey_PixelAspectRatioHorizontalSpacing as String] as? NSNumber)?.doubleValue ?? 1
        let v = (pasp[kCMFormatDescriptionKey_PixelAspectRatioVerticalSpacing as String] as? NSNumber)?.doubleValue ?? 1
        if h > 0 && v > 0 && abs(h - v) > 0.001 {
          sarIsSquareOrMissing = false
        }
      }
    }

    let audioTrack = loadedData.tracks.first(where: { $0.mediaType == .audio })
    var audioCodec: FourCharCode?
    var audioOrigin: CMTime?
    if let aTrack = audioTrack {
      let (audioFormatDescs, audioTimeRange, audioSegments) = try await aTrack.load(
        .formatDescriptions,
        .timeRange,
        .segments
      )
      if let desc = audioFormatDescs.first {
        let fd = desc as CMFormatDescription
        audioCodec = CMFormatDescriptionGetMediaSubType(fd)
      }
      audioOrigin = audioSegments.first(where: { !$0.isEmpty })?.timeMapping.target.start ?? audioTimeRange.start
    }

    let videoOrigin = videoSegments.first(where: { !$0.isEmpty })?.timeMapping.target.start ?? .zero

    return MediaTrackFacts(
      width: naturalW,
      height: naturalH,
      displayWidth: displayW,
      displayHeight: displayH,
      durationSec: durationSec,
      fps: fps,
      videoCodec: videoCodec,
      audioCodec: audioCodec,
      hasAudio: audioTrack != nil,
      sarIsSquareOrMissing: sarIsSquareOrMissing,
      videoOrigin: videoOrigin,
      audioOrigin: audioOrigin,
      sizeBytes: sizeBytes
    )
  }

  private static func isSupportedVideoCodec(_ codec: FourCharCode) -> Bool {
    codec == kCMVideoCodecType_H264 ||
      codec == kCMVideoCodecType_HEVC ||
      codec == kCMVideoCodecType_HEVCWithAlpha ||
      fourCC("avc1") == codec ||
      fourCC("avc3") == codec ||
      fourCC("hvc1") == codec ||
      fourCC("hev1") == codec
  }

  private static func isSupportedMp4AudioCodec(_ codec: FourCharCode) -> Bool {
    codec == kAudioFormatMPEG4AAC ||
      codec == kAudioFormatMPEG4AAC_HE ||
      codec == kAudioFormatMPEG4AAC_HE_V2 ||
      codec == kAudioFormatMPEG4AAC_LD ||
      codec == kAudioFormatMPEG4AAC_ELD ||
      codec == kAudioFormatMPEGLayer3 ||
      codec == fourCC("mp4a") ||
      codec == fourCC(".mp3")
  }

  private static func fourCC(_ s: String) -> FourCharCode {
    var result: FourCharCode = 0
    for byte in s.utf8.prefix(4) {
      result = (result << 8) | FourCharCode(byte)
    }
    return result
  }

  private static func dimensionsCompliant(width: Int, height: Int) -> Bool {
    guard width >= minDimension && height >= minDimension && width <= maxDimension && height <= maxDimension else {
      return false
    }
    let pixels = Int64(width) * Int64(height)
    return pixels >= Int64(minPixels) && pixels <= Int64(maxPixels)
  }

  private static func checkMediaCompliance(boxes: BoxInspection, facts: MediaTrackFacts) -> (Bool, String) {
    if !boxes.compliant {
      return (false, boxes.reason)
    }
    let effectiveFps = boxes.estimatedFps > 0 ? boxes.estimatedFps : facts.fps
    if effectiveFps > 0 && (effectiveFps < minFps || effectiveFps > maxFps) {
      return (false, "fps_out_of_range")
    }
    if !isSupportedVideoCodec(facts.videoCodec) {
      return (false, "unsupported_video_codec")
    }
    if !facts.sarIsSquareOrMissing {
      return (false, "unsupported_sar")
    }
    if !dimensionsCompliant(width: facts.displayWidth, height: facts.displayHeight) {
      return (false, "dimensions_out_of_range")
    }
    if let aCodec = facts.audioCodec, !isSupportedMp4AudioCodec(aCodec) {
      return (false, "unsupported_audio_codec")
    }
    return (true, "ok")
  }

  static func inspectVideo(url: URL) async throws -> [String: Any] {
    let cacheDir = try prepareCacheDirectory()
    let staged = try stageSourceIfNeeded(url: url, cacheDir: cacheDir)
    defer {
      if let cleanup = staged.cleanupURL {
        try? FileManager.default.removeItem(at: cleanup)
      }
    }
    let workingURL = staged.workingURL
    let boxes = inspectIsoBmffBoxes(url: workingURL)
    let facts = try await readTrackFacts(url: workingURL)
    let (compliant, reason) = checkMediaCompliance(boxes: boxes, facts: facts)
    let effectiveFps = boxes.estimatedFps > 0 ? boxes.estimatedFps : facts.fps
    return [
      "compliant": compliant,
      "needsNormalization": !compliant,
      "reason": reason,
      "width": facts.displayWidth,
      "height": facts.displayHeight,
      "durationSec": facts.durationSec,
      "fps": effectiveFps,
      "sizeBytes": facts.sizeBytes,
    ]
  }

  static func normalizeVideo(
    url: URL,
    force: Bool,
    onProgress: ((String, Double) -> Void)? = nil,
    cancelToken: NormalizationCancelToken? = nil
  ) async throws -> [String: Any] {
    onProgress?("inspect", 0.05)
    let cacheDir = try prepareCacheDirectory()
    pruneCacheDirectory(cacheDir, excluding: url)

    let staged = try stageSourceIfNeeded(url: url, cacheDir: cacheDir)
    var keepStagedOutput = false
    defer {
      if !keepStagedOutput, let cleanup = staged.cleanupURL {
        try? FileManager.default.removeItem(at: cleanup)
      }
    }
    let workingURL = staged.workingURL

    let initialBoxes = inspectIsoBmffBoxes(url: workingURL)
    let initialFacts = try await readTrackFacts(url: workingURL)
    let (initialCompliant, initialReason) = checkMediaCompliance(boxes: initialBoxes, facts: initialFacts)
    let initialFps = initialBoxes.estimatedFps > 0 ? initialBoxes.estimatedFps : initialFacts.fps
    onProgress?("inspect", 0.15)

    if cancelToken?.isCancelled == true {
      throw makeError(code: 10, message: "已取消视频格式转换")
    }

    if !force && initialCompliant {
      if staged.cleanupURL != nil {
        keepStagedOutput = true
      }
      let outMime = workingURL.pathExtension.lowercased() == "mov" ? "video/quicktime" : "video/mp4"
      onProgress?("inspect", 1.0)
      return [
        "normalized": false,
        "uri": workingURL.absoluteString,
        "fileName": url.lastPathComponent,
        "mimeType": outMime,
        "bytes": initialFacts.sizeBytes,
        "width": initialFacts.displayWidth,
        "height": initialFacts.displayHeight,
        "durationSec": initialFacts.durationSec,
        "fps": initialFps,
        "reason": "ok",
      ]
    }

    let readerSourceURL = workingURL
    let outURL = cacheDir.appendingPathComponent("norm-\(Int64(Date().timeIntervalSince1970 * 1000))-\(UUID().uuidString.prefix(8)).mp4")

    let canPass1 = !force &&
      isSupportedVideoCodec(initialFacts.videoCodec) &&
      initialFacts.sarIsSquareOrMissing &&
      dimensionsCompliant(width: initialFacts.displayWidth, height: initialFacts.displayHeight) &&
      initialFps >= minFps &&
      initialFps <= maxFps &&
      CMTimeCompare(initialFacts.videoOrigin, .zero) >= 0 &&
      initialBoxes.reason != "fragmented"

    var usedMode = "transcode"
    var pass1Succeeded = false
    var verifiedBoxes: BoxInspection?
    var verifiedFacts: MediaTrackFacts?

    if canPass1 {
      let pass1 = await remuxCleanMP4(
        srcURL: readerSourceURL,
        outURL: outURL,
        reencodeVideo: false,
        facts: initialFacts,
        sourceFps: initialFps,
        includeAudio: true,
        onProgress: { pct in
          onProgress?("pass1", 0.15 + pct * 0.8)
        },
        cancelToken: cancelToken
      )
      if cancelToken?.isCancelled == true {
        try? FileManager.default.removeItem(at: outURL)
        throw makeError(code: 10, message: "已取消视频格式转换")
      }
      if pass1.ok {
        let outBoxes = inspectIsoBmffBoxes(url: outURL)
        if let outFacts = try? await readTrackFacts(url: outURL) {
          let (outCompliant, _) = checkMediaCompliance(boxes: outBoxes, facts: outFacts)
          let outFps = outBoxes.estimatedFps > 0 ? outBoxes.estimatedFps : outFacts.fps
          if outCompliant && outFps >= minFps && outFps <= maxFps {
            usedMode = "passthrough"
            pass1Succeeded = true
            verifiedBoxes = outBoxes
            verifiedFacts = outFacts
          }
        }
      }
      if !pass1Succeeded {
        try? FileManager.default.removeItem(at: outURL)
      }
    }

    if !pass1Succeeded {
      if min(initialFacts.displayWidth, initialFacts.displayHeight) < minDimension ||
         Int64(initialFacts.displayWidth) * Int64(initialFacts.displayHeight) < Int64(minPixels) {
        throw makeError(code: 8, message: "视频分辨率低于最低要求（dimensions_out_of_range），请更换清晰度更高的视频")
      }
      var pass2 = await remuxCleanMP4(
        srcURL: readerSourceURL,
        outURL: outURL,
        reencodeVideo: true,
        facts: initialFacts,
        sourceFps: initialFps,
        includeAudio: true,
        onProgress: { pct in
          onProgress?("pass2", 0.15 + pct * 0.8)
        },
        cancelToken: cancelToken
      )
      if cancelToken?.isCancelled == true {
        try? FileManager.default.removeItem(at: outURL)
        throw makeError(code: 10, message: "已取消视频格式转换")
      }
      if !pass2.ok && pass2.detail.hasPrefix("audio") {
        try? FileManager.default.removeItem(at: outURL)
        pass2 = await remuxCleanMP4(
          srcURL: readerSourceURL,
          outURL: outURL,
          reencodeVideo: true,
          facts: initialFacts,
          sourceFps: initialFps,
          includeAudio: false,
          onProgress: { pct in
            onProgress?("pass2", 0.15 + pct * 0.8)
          },
          cancelToken: cancelToken
        )
        if cancelToken?.isCancelled == true {
          try? FileManager.default.removeItem(at: outURL)
          throw makeError(code: 10, message: "已取消视频格式转换")
        }
      }
      guard pass2.ok else {
        try? FileManager.default.removeItem(at: outURL)
        throw makeError(code: 7, message: "参考视频格式转换失败（\(pass2.detail)），请尝试重新导出 MP4 后重试")
      }
    }

    let finalBoxes: BoxInspection
    let finalFacts: MediaTrackFacts
    if let reusedBoxes = verifiedBoxes, let reusedFacts = verifiedFacts {
      finalBoxes = reusedBoxes
      finalFacts = reusedFacts
    } else {
      finalBoxes = inspectIsoBmffBoxes(url: outURL)
      finalFacts = try await readTrackFacts(url: outURL)
    }
    let (finalCompliant, finalReason) = checkMediaCompliance(boxes: finalBoxes, facts: finalFacts)
    guard finalCompliant else {
      try? FileManager.default.removeItem(at: outURL)
      throw makeError(code: 8, message: "视频转换后仍不符合要求（\(finalReason)），请重新导出 MP4 后重试")
    }

    let finalFps = finalBoxes.estimatedFps > 0 ? finalBoxes.estimatedFps : finalFacts.fps
    onProgress?(pass1Succeeded ? "pass1" : "pass2", 1.0)
    return [
      "normalized": true,
      "mode": usedMode,
      "uri": outURL.absoluteString,
      "fileName": outURL.lastPathComponent,
      "mimeType": "video/mp4",
      "bytes": finalFacts.sizeBytes,
      "width": finalFacts.displayWidth,
      "height": finalFacts.displayHeight,
      "durationSec": finalFacts.durationSec,
      "fps": finalFps,
      "reason": initialReason,
    ]
  }

  private static func prepareCacheDirectory() throws -> URL {
    let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
      ?? FileManager.default.temporaryDirectory
    let dir = base.appendingPathComponent(cacheDirName, isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }

  private static func sniffContainerExtension(url: URL) -> String {
    let accessed = url.startAccessingSecurityScopedResource()
    defer {
      if accessed {
        url.stopAccessingSecurityScopedResource()
      }
    }
    guard let handle = try? FileHandle(forReadingFrom: url) else {
      return "mp4"
    }
    defer {
      try? handle.close()
    }
    guard let header = try? handle.read(upToCount: 12), header.count >= 12 else {
      return "mp4"
    }
    let boxType = String(bytes: header[4..<8], encoding: .isoLatin1)
    let brand = String(bytes: header[8..<12], encoding: .isoLatin1)
    if boxType == "ftyp" && brand == "qt  " {
      return "mov"
    }
    return "mp4"
  }

  /// Copies sources outside the app sandbox (or missing standard mp4/mov extensions) into Caches so AVFoundation avoids AVErrorSandboxExtensionDenied (-11884) in mediaserverd.
  private static func stageSourceIfNeeded(url: URL, cacheDir: URL) throws -> (workingURL: URL, cleanupURL: URL?) {
    let resolvedSrc = url.resolvingSymlinksInPath().path
    let resolvedHome = URL(fileURLWithPath: NSHomeDirectory()).resolvingSymlinksInPath().path
    let rawExt = url.pathExtension.lowercased()
    let isInsideSandbox = resolvedSrc.hasPrefix(resolvedHome + "/")
    let hasStandardExt = (rawExt == "mov" || rawExt == "mp4")
    if isInsideSandbox && hasStandardExt {
      return (url, nil)
    }

    let accessed = url.startAccessingSecurityScopedResource()
    defer {
      if accessed {
        url.stopAccessingSecurityScopedResource()
      }
    }

    if let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
       let sizeBytes = (attrs[.size] as? NSNumber)?.int64Value,
       sizeBytes <= 0 || sizeBytes > maxVideoBytes {
      throw makeError(code: 5, message: "视频文件为空或超过 200 MB 上限")
    }

    let ext = hasStandardExt ? rawExt : sniffContainerExtension(url: url)
    let stagedURL = cacheDir.appendingPathComponent("src-\(UUID().uuidString.prefix(8)).\(ext)")
    let fm = FileManager.default
    try? fm.removeItem(at: stagedURL)

    // Prefer O(1) APFS clone first; fall back to chunked FileHandle copy wrapped in autoreleasepool.
    do {
      try fm.copyItem(at: url, to: stagedURL)
      return (stagedURL, stagedURL)
    } catch {
      try? fm.removeItem(at: stagedURL)
    }

    do {
      guard fm.createFile(atPath: stagedURL.path, contents: nil) else {
        throw makeError(code: 9, message: "无法读取相册视频文件，请重试")
      }
      let reader = try FileHandle(forReadingFrom: url)
      let writer = try FileHandle(forWritingTo: stagedURL)
      defer {
        try? reader.close()
        try? writer.close()
      }
      let chunkSize = 1024 * 1024
      while true {
        var reachedEOF = false
        try autoreleasepool {
          let chunk = try reader.read(upToCount: chunkSize)
          guard let data = chunk, !data.isEmpty else {
            reachedEOF = true
            return
          }
          try writer.write(contentsOf: data)
        }
        if reachedEOF {
          break
        }
      }
      return (stagedURL, stagedURL)
    } catch {
      try? fm.removeItem(at: stagedURL)
      throw makeError(code: 9, message: "无法读取相册视频文件，请重试")
    }
  }

  private static func pruneCacheDirectory(_ dir: URL, excluding excludedURL: URL? = nil) {
    guard let items = try? FileManager.default.contentsOfDirectory(
      at: dir,
      includingPropertiesForKeys: [.contentModificationDateKey],
      options: [.skipsHiddenFiles]
    ) else { return }

    let excludedPath = excludedURL?.resolvingSymlinksInPath().path
    let now = Date()
    var sorted: [(URL, Date)] = items.compactMap { item in
      if let excludedPath, item.resolvingSymlinksInPath().path == excludedPath {
        return nil
      }
      let date = (try? item.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
      if now.timeIntervalSince(date) > maxCachedAgeSec {
        try? FileManager.default.removeItem(at: item)
        return nil
      }
      return (item, date)
    }
    sorted.sort { $0.1 > $1.1 }
    if sorted.count >= maxCachedFiles {
      for (item, _) in sorted.dropFirst(maxCachedFiles - 1) {
        try? FileManager.default.removeItem(at: item)
      }
    }
  }

  private static func computeTargetEncodedDimensions(naturalWidth: Int, naturalHeight: Int) -> (Int, Int) {
    var w = Double(max(2, naturalWidth))
    var h = Double(max(2, naturalHeight))
    let longEdge = max(w, h)
    let shortEdge = min(w, h)
    if longEdge > 1920.0 || w * h > Double(maxPixels) {
      let capScale = min(1920.0 / longEdge, sqrt(Double(maxPixels) / (w * h)))
      let floorScale: Double
      if shortEdge >= Double(minDimension) && w * h >= Double(minPixels) {
        floorScale = max(Double(minDimension) / shortEdge, sqrt(Double(minPixels) / (w * h)))
      } else {
        floorScale = 0
      }
      let scale = min(1.0, max(capScale, floorScale))
      w *= scale
      h *= scale
    }
    let evenW = max(2, Int((w / 2.0).rounded()) * 2)
    let evenH = max(2, Int((h / 2.0).rounded()) * 2)
    return (evenW, evenH)
  }

  private static func makeStereoChannelLayoutData() -> Data {
    var layout = AudioChannelLayout(
      mChannelLayoutTag: kAudioChannelLayoutTag_Stereo,
      mChannelBitmap: AudioChannelBitmap(rawValue: 0),
      mNumberChannelDescriptions: 0,
      mChannelDescriptions: AudioChannelDescription(
        mChannelLabel: kAudioChannelLabel_Unknown,
        mChannelFlags: AudioChannelFlags(rawValue: 0),
        mCoordinates: (0, 0, 0)
      )
    )
    return Data(bytes: &layout, count: MemoryLayout<AudioChannelLayout>.size)
  }

  private static func makeSilentAudioBuffer(
    frameCount: Int,
    sampleRate: Double,
    channels: Int,
    pts: CMTime,
    formatDescription sourceFormatDesc: CMAudioFormatDescription?
  ) -> CMSampleBuffer? {
    guard frameCount > 0 else { return nil }
    let formatDesc: CMAudioFormatDescription
    if let existing = sourceFormatDesc {
      formatDesc = existing
    } else {
      var asbd = AudioStreamBasicDescription(
        mSampleRate: sampleRate,
        mFormatID: kAudioFormatLinearPCM,
        mFormatFlags: kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
        mBytesPerPacket: UInt32(channels * 2),
        mFramesPerPacket: 1,
        mBytesPerFrame: UInt32(channels * 2),
        mChannelsPerFrame: UInt32(channels),
        mBitsPerChannel: 16,
        mReserved: 0
      )
      var layout = AudioChannelLayout(
        mChannelLayoutTag: kAudioChannelLayoutTag_Stereo,
        mChannelBitmap: AudioChannelBitmap(rawValue: 0),
        mNumberChannelDescriptions: 0,
        mChannelDescriptions: AudioChannelDescription(
          mChannelLabel: kAudioChannelLabel_Unknown,
          mChannelFlags: AudioChannelFlags(rawValue: 0),
          mCoordinates: (0, 0, 0)
        )
      )
      var created: CMAudioFormatDescription?
      guard CMAudioFormatDescriptionCreate(
        allocator: kCFAllocatorDefault,
        asbd: &asbd,
        layoutSize: MemoryLayout<AudioChannelLayout>.size,
        layout: &layout,
        magicCookieSize: 0,
        magicCookie: nil,
        extensions: nil,
        formatDescriptionOut: &created
      ) == noErr, let fd = created else {
        return nil
      }
      formatDesc = fd
    }
    let byteCount = frameCount * channels * 2
    var blockBuf: CMBlockBuffer?
    guard CMBlockBufferCreateWithMemoryBlock(
      allocator: kCFAllocatorDefault,
      memoryBlock: nil,
      blockLength: byteCount,
      blockAllocator: kCFAllocatorDefault,
      customBlockSource: nil,
      offsetToData: 0,
      dataLength: byteCount,
      flags: kCMBlockBufferAssureMemoryNowFlag,
      blockBufferOut: &blockBuf
    ) == noErr, let bb = blockBuf else {
      return nil
    }
    CMBlockBufferFillDataBytes(with: 0, blockBuffer: bb, offsetIntoDestination: 0, dataLength: byteCount)
    var timing = CMSampleTimingInfo(
      duration: CMTime(value: 1, timescale: CMTimeScale(sampleRate)),
      presentationTimeStamp: pts,
      decodeTimeStamp: .invalid
    )
    var sampleBuf: CMSampleBuffer?
    guard CMSampleBufferCreate(
      allocator: kCFAllocatorDefault,
      dataBuffer: bb,
      dataReady: true,
      makeDataReadyCallback: nil,
      refcon: nil,
      formatDescription: formatDesc,
      sampleCount: frameCount,
      sampleTimingEntryCount: 1,
      sampleTimingArray: &timing,
      sampleSizeEntryCount: 0,
      sampleSizeArray: nil,
      sampleBufferOut: &sampleBuf
    ) == noErr else {
      return nil
    }
    return sampleBuf
  }

  private static func retimedSampleBuffer(
    _ sample: CMSampleBuffer,
    shiftBy offset: CMTime? = nil,
    overridePTS: CMTime? = nil,
    overrideDuration: CMTime? = nil
  ) -> CMSampleBuffer? {
    var count: CMItemCount = 0
    CMSampleBufferGetSampleTimingInfoArray(sample, entryCount: 0, arrayToFill: nil, entriesNeededOut: &count)
    guard count > 0 else { return sample }
    var timings = Array(repeating: CMSampleTimingInfo(), count: count)
    CMSampleBufferGetSampleTimingInfoArray(sample, entryCount: count, arrayToFill: &timings, entriesNeededOut: &count)
    for i in 0..<count {
      if let forcedPTS = overridePTS {
        timings[i].presentationTimeStamp = forcedPTS
        timings[i].decodeTimeStamp = .invalid
      } else if let delta = offset {
        if timings[i].presentationTimeStamp.isValid {
          timings[i].presentationTimeStamp = CMTimeSubtract(timings[i].presentationTimeStamp, delta)
        }
        if timings[i].decodeTimeStamp.isValid {
          timings[i].decodeTimeStamp = CMTimeSubtract(timings[i].decodeTimeStamp, delta)
        }
      }
      if let forcedDuration = overrideDuration {
        timings[i].duration = forcedDuration
      }
    }
    var out: CMSampleBuffer?
    let status = CMSampleBufferCreateCopyWithNewTiming(
      allocator: kCFAllocatorDefault,
      sampleBuffer: sample,
      sampleTimingEntryCount: count,
      sampleTimingArray: &timings,
      sampleBufferOut: &out
    )
    return status == noErr ? out : nil
  }

  private static func remuxCleanMP4(
    srcURL: URL,
    outURL: URL,
    reencodeVideo: Bool,
    facts: MediaTrackFacts,
    sourceFps: Double,
    includeAudio: Bool = true,
    onProgress: ((Double) -> Void)? = nil,
    cancelToken: NormalizationCancelToken? = nil
  ) async -> (ok: Bool, detail: String) {
    guard #available(iOS 15.0, *) else {
      return (false, "unsupported_os")
    }
    try? FileManager.default.removeItem(at: outURL)
    let asset = AVURLAsset(url: srcURL, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    let tracks: [AVAssetTrack]
    do {
      tracks = try await asset.load(.tracks)
    } catch {
      return (false, formatFailureDetail("tracks_load", error: error))
    }
    guard let videoTrack = tracks.first(where: { $0.mediaType == .video }) else {
      return (false, "missing_video_track")
    }
    let audioTrack = includeAudio ? tracks.first(where: { $0.mediaType == .audio }) : nil

    let transform: CGAffineTransform
    let videoFormatDescs: [CMFormatDescription]
    let estimatedDataRate: Float
    do {
      let loaded = try await videoTrack.load(.preferredTransform, .formatDescriptions, .estimatedDataRate)
      transform = loaded.0
      videoFormatDescs = loaded.1
      estimatedDataRate = loaded.2
    } catch {
      return (false, formatFailureDetail("video_props_load", error: error))
    }

    var audioFormatHint: CMFormatDescription?
    if let aTrack = audioTrack {
      if let descs = try? await aTrack.load(.formatDescriptions) {
        audioFormatHint = descs.first
      }
    }

    let reader: AVAssetReader
    let writer: AVAssetWriter
    do {
      reader = try AVAssetReader(asset: asset)
      writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
    } catch {
      return (false, formatFailureDetail("init_rw", error: error))
    }
    writer.shouldOptimizeForNetworkUse = true

    let videoOutput: AVAssetReaderTrackOutput
    let videoInput: AVAssetWriterInput
    var pixelBufferAdaptor: AVAssetWriterInputPixelBufferAdaptor?

    // Pass 2 always locks clean CFR within [24, 60] so borderline 24.0/23.976fps edits never drift below 24fps.
    let targetFps: Int32
    if sourceFps > maxFps {
      targetFps = 30
    } else if sourceFps < 24.5 {
      targetFps = 24
    } else {
      targetFps = min(60, max(24, Int32(sourceFps.rounded())))
    }

    let lowFpsNeedsDup = reencodeVideo && sourceFps > 0 && sourceFps < 23.0

    if !reencodeVideo {
      videoOutput = AVAssetReaderTrackOutput(track: videoTrack, outputSettings: nil)
      let hint = videoFormatDescs.first
      videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: hint)
      videoInput.transform = transform
    } else {
      let (encW, encH) = computeTargetEncodedDimensions(naturalWidth: facts.width, naturalHeight: facts.height)
      videoOutput = AVAssetReaderTrackOutput(track: videoTrack, outputSettings: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
      ])
      videoOutput.alwaysCopiesSampleData = lowFpsNeedsDup
      let estimated = Int(estimatedDataRate > 0 ? estimatedDataRate : 6_000_000)
      let bitrate = max(2_000_000, min(8_000_000, estimated))
      let compressionProps: [String: Any] = [
        AVVideoAverageBitRateKey: bitrate,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoAllowFrameReorderingKey: false,
        AVVideoExpectedSourceFrameRateKey: Int(targetFps),
      ]
      videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: encW,
        AVVideoHeightKey: encH,
        AVVideoScalingModeKey: AVVideoScalingModeResizeAspect,
        AVVideoCompressionPropertiesKey: compressionProps,
      ])
      videoInput.transform = transform
      pixelBufferAdaptor = AVAssetWriterInputPixelBufferAdaptor(
        assetWriterInput: videoInput,
        sourcePixelBufferAttributes: nil
      )
    }
    videoInput.expectsMediaDataInRealTime = false

    guard reader.canAdd(videoOutput), writer.canAdd(videoInput) else {
      return (false, "can_add_video")
    }
    reader.add(videoOutput)
    writer.add(videoInput)

    let videoOrigin = facts.videoOrigin
    let audioOriginSec = facts.audioOrigin.map { CMTimeGetSeconds($0) } ?? 0
    let canPassthroughAudio = !reencodeVideo &&
      CMTimeCompare(videoOrigin, .zero) == 0 &&
      (facts.audioCodec == kAudioFormatMPEG4AAC || facts.audioCodec == fourCC("mp4a")) &&
      audioOriginSec.isFinite && audioOriginSec >= 0 && audioOriginSec <= 0.005

    var audioOutput: AVAssetReaderTrackOutput?
    var audioInput: AVAssetWriterInput?
    if let aTrack = audioTrack {
      let aOut: AVAssetReaderTrackOutput
      let aIn: AVAssetWriterInput
      if canPassthroughAudio {
        aOut = AVAssetReaderTrackOutput(track: aTrack, outputSettings: nil)
        aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: nil, sourceFormatHint: audioFormatHint)
      } else {
        let layoutData = makeStereoChannelLayoutData()
        aOut = AVAssetReaderTrackOutput(track: aTrack, outputSettings: [
          AVFormatIDKey: kAudioFormatLinearPCM,
          AVLinearPCMBitDepthKey: 16,
          AVLinearPCMIsBigEndianKey: false,
          AVLinearPCMIsFloatKey: false,
          AVLinearPCMIsNonInterleaved: false,
          AVSampleRateKey: targetSampleRate,
          AVNumberOfChannelsKey: targetChannels,
          AVChannelLayoutKey: layoutData,
        ])
        aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: [
          AVFormatIDKey: kAudioFormatMPEG4AAC,
          AVSampleRateKey: targetSampleRate,
          AVNumberOfChannelsKey: targetChannels,
          AVChannelLayoutKey: layoutData,
          AVEncoderBitRateKey: 128_000,
        ])
      }
      aIn.expectsMediaDataInRealTime = false
      if reader.canAdd(aOut) && writer.canAdd(aIn) {
        reader.add(aOut)
        writer.add(aIn)
        audioOutput = aOut
        audioInput = aIn
      }
    }

    guard reader.startReading() else {
      return (false, formatFailureDetail("reader_start", error: reader.error))
    }
    guard writer.startWriting() else {
      return (false, formatFailureDetail("writer_start", error: writer.error))
    }
    writer.startSession(atSourceTime: .zero)

    let pipelineQueue = DispatchQueue(label: "com.starmiro.normalizer.pipeline", qos: .userInitiated)
    let videoQueue = DispatchQueue(label: "com.starmiro.normalizer.video")
    let audioQueue = DispatchQueue(label: "com.starmiro.normalizer.audio")
    let totalDurationSec = max(0.1, facts.durationSec)

    let lock = NSLock()
    var writeFailed = false
    var failureDetail = ""

    func isFailed() -> Bool {
      lock.lock()
      let val = writeFailed || (cancelToken?.isCancelled == true)
      lock.unlock()
      return val
    }

    func markFailed(_ stage: String, error: Error? = nil) {
      var shouldCancelReader = false
      lock.lock()
      if !writeFailed {
        writeFailed = true
        failureDetail = formatFailureDetail(stage, error: error)
        shouldCancelReader = true
      }
      lock.unlock()
      if shouldCancelReader {
        reader.cancelReading()
      }
    }

    cancelToken?.setHandler {
      markFailed("cancelled")
    }
    defer {
      cancelToken?.setHandler(nil)
    }

    var emittedVideoFrames: Int64 = 0

    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      let group = DispatchGroup()
      group.enter()
      var videoBasePTS: CMTime?
      var pendingDupPixelBuffer: CVPixelBuffer?
      var pendingDupTargetCount: Int64 = 0
      var videoFinished = false

      videoInput.requestMediaDataWhenReady(on: videoQueue) {
        while videoInput.isReadyForMoreMediaData && !videoFinished {
          if isFailed() {
            videoFinished = true
            videoInput.markAsFinished()
            group.leave()
            return
          }
          var shouldBreakLoop = false
          autoreleasepool {
            if reencodeVideo, let adaptor = pixelBufferAdaptor, let dupPB = pendingDupPixelBuffer {
              if emittedVideoFrames < pendingDupTargetCount {
                let pts = CMTime(value: emittedVideoFrames, timescale: targetFps)
                if !adaptor.append(dupPB, withPresentationTime: pts) {
                  markFailed("video_dup_append", error: writer.error)
                  videoFinished = true
                  videoInput.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                emittedVideoFrames += 1
                return
              }
              pendingDupPixelBuffer = nil
            }

            guard let sample = videoOutput.copyNextSampleBuffer() else {
              if reader.status == .failed {
                markFailed("video_read", error: reader.error)
              }
              videoFinished = true
              videoInput.markAsFinished()
              group.leave()
              shouldBreakLoop = true
              return
            }
            if CMSampleBufferGetNumSamples(sample) == 0 {
              return
            }
            let rawPTS = CMSampleBufferGetPresentationTimeStamp(sample)
            if !rawPTS.isValid {
              return
            }

            if reencodeVideo {
              guard let adaptor = pixelBufferAdaptor,
                    let pixelBuffer = CMSampleBufferGetImageBuffer(sample) else {
                return
              }
              if videoBasePTS == nil {
                videoBasePTS = rawPTS
              }
              guard let base = videoBasePTS else { return }
              let relSec = max(0.0, CMTimeGetSeconds(CMTimeSubtract(rawPTS, base)))
              if emittedVideoFrames > 0 {
                let nextTargetSec = Double(emittedVideoFrames) / Double(targetFps)
                if relSec + 0.002 < nextTargetSec {
                  return
                }
              }
              let pts = CMTime(value: emittedVideoFrames, timescale: targetFps)
              if !adaptor.append(pixelBuffer, withPresentationTime: pts) {
                markFailed("video_append", error: writer.error)
                videoFinished = true
                videoInput.markAsFinished()
                group.leave()
                shouldBreakLoop = true
                return
              }
              emittedVideoFrames += 1
              onProgress?(min(0.99, relSec / totalDurationSec))
              if lowFpsNeedsDup {
                let desiredCount = Int64(floor(relSec * Double(targetFps) + 0.001)) + 1
                if desiredCount > emittedVideoFrames {
                  pendingDupPixelBuffer = pixelBuffer
                  pendingDupTargetCount = min(desiredCount, emittedVideoFrames + Int64(targetFps))
                }
              }
            } else {
              let outSample: CMSampleBuffer
              if CMTimeCompare(videoOrigin, .zero) > 0 {
                guard let shifted = retimedSampleBuffer(sample, shiftBy: videoOrigin) else {
                  markFailed("pass1_video_retime")
                  videoFinished = true
                  videoInput.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                outSample = shifted
              } else {
                outSample = sample
              }
              let adjPTS = CMSampleBufferGetPresentationTimeStamp(outSample)
              let adjDTS = CMSampleBufferGetDecodeTimeStamp(outSample)
              if CMTimeCompare(adjPTS, .zero) < 0 || (adjDTS.isValid && CMTimeCompare(adjDTS, .zero) < 0) {
                markFailed("pass1_negative_ts")
                videoFinished = true
                videoInput.markAsFinished()
                group.leave()
                shouldBreakLoop = true
                return
              }
              if !videoInput.append(outSample) {
                markFailed("pass1_video_append", error: writer.error)
                videoFinished = true
                videoInput.markAsFinished()
                group.leave()
                shouldBreakLoop = true
                return
              }
              emittedVideoFrames += 1
              let adjSec = max(0.0, CMTimeGetSeconds(adjPTS))
              onProgress?(min(0.99, adjSec / totalDurationSec))
            }
          }
          if shouldBreakLoop {
            return
          }
        }
      }

      if let aOut = audioOutput, let aIn = audioInput {
        group.enter()
        let audioTimescale = CMTimeScale(targetSampleRate)
        let unitAudioDuration = CMTime(value: 1, timescale: audioTimescale)
        var pendingSilenceFrames: Int?
        var audioCursorFrames: Int64 = 0
        var bufferedFirst: CMSampleBuffer?
        var capturedAudioFormatDesc: CMAudioFormatDescription?
        var audioFinished = false

        aIn.requestMediaDataWhenReady(on: audioQueue) {
          while aIn.isReadyForMoreMediaData && !audioFinished {
            if isFailed() {
              audioFinished = true
              aIn.markAsFinished()
              group.leave()
              return
            }
            var shouldBreakLoop = false
            autoreleasepool {
              if canPassthroughAudio {
                guard let sample = aOut.copyNextSampleBuffer() else {
                  if reader.status == .failed {
                    markFailed("pass1_audio_read", error: reader.error)
                  }
                  audioFinished = true
                  aIn.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                if CMSampleBufferGetNumSamples(sample) <= 0 {
                  return
                }
                let rawPTS = CMSampleBufferGetPresentationTimeStamp(sample)
                let rawDTS = CMSampleBufferGetDecodeTimeStamp(sample)
                if !rawPTS.isValid || CMTimeCompare(rawPTS, .zero) < 0 || (rawDTS.isValid && CMTimeCompare(rawDTS, .zero) < 0) {
                  markFailed("pass1_audio_negative_ts")
                  audioFinished = true
                  aIn.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                if !aIn.append(sample) {
                  markFailed("pass1_audio_append", error: writer.error)
                  audioFinished = true
                  aIn.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                return
              }

              if let remaining = pendingSilenceFrames, remaining > 0 {
                let chunk = min(remaining, 4096)
                let pts = CMTime(value: audioCursorFrames, timescale: audioTimescale)
                guard let silent = makeSilentAudioBuffer(
                  frameCount: chunk,
                  sampleRate: targetSampleRate,
                  channels: targetChannels,
                  pts: pts,
                  formatDescription: capturedAudioFormatDesc
                ) else {
                  markFailed("audio_silence_alloc")
                  audioFinished = true
                  aIn.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                if !aIn.append(silent) {
                  markFailed("audio_silence_append", error: writer.error)
                  audioFinished = true
                  aIn.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                audioCursorFrames += Int64(chunk)
                pendingSilenceFrames = remaining - chunk
                return
              }

              if let first = bufferedFirst {
                bufferedFirst = nil
                let pts = CMTime(value: audioCursorFrames, timescale: audioTimescale)
                guard let retimed = retimedSampleBuffer(
                  first,
                  overridePTS: pts,
                  overrideDuration: unitAudioDuration
                ) else {
                  markFailed("audio_first_retime")
                  audioFinished = true
                  aIn.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                if !aIn.append(retimed) {
                  markFailed("audio_first_append", error: writer.error)
                  audioFinished = true
                  aIn.markAsFinished()
                  group.leave()
                  shouldBreakLoop = true
                  return
                }
                audioCursorFrames += Int64(max(0, CMSampleBufferGetNumSamples(first)))
                return
              }

              guard let sample = aOut.copyNextSampleBuffer() else {
                if reader.status == .failed {
                  markFailed("audio_read", error: reader.error)
                }
                audioFinished = true
                aIn.markAsFinished()
                group.leave()
                shouldBreakLoop = true
                return
              }
              let numSamples = CMSampleBufferGetNumSamples(sample)
              if numSamples <= 0 {
                return
              }

              if pendingSilenceFrames == nil {
                capturedAudioFormatDesc = CMSampleBufferGetFormatDescription(sample)
                let rawPTS = CMSampleBufferGetPresentationTimeStamp(sample)
                let relSec = CMTimeGetSeconds(CMTimeSubtract(rawPTS, videoOrigin))
                if relSec.isFinite && relSec > 0.005 && relSec < 29.0 {
                  pendingSilenceFrames = Int(floor(relSec * targetSampleRate))
                } else {
                  pendingSilenceFrames = 0
                }
                bufferedFirst = sample
                return
              }

              let pts = CMTime(value: audioCursorFrames, timescale: audioTimescale)
              guard let retimed = retimedSampleBuffer(
                sample,
                overridePTS: pts,
                overrideDuration: unitAudioDuration
              ) else {
                markFailed("audio_retime")
                audioFinished = true
                aIn.markAsFinished()
                group.leave()
                shouldBreakLoop = true
                return
              }
              if !aIn.append(retimed) {
                markFailed("audio_append", error: writer.error)
                audioFinished = true
                aIn.markAsFinished()
                group.leave()
                shouldBreakLoop = true
                return
              }
              audioCursorFrames += Int64(numSamples)
            }
            if shouldBreakLoop {
              return
            }
          }
        }
      }

      group.notify(queue: pipelineQueue) {
        continuation.resume()
      }
    }

    lock.lock()
    let preFinishFailed = writeFailed
    let preFinishDetail = failureDetail
    lock.unlock()

    if !preFinishFailed && reencodeVideo && emittedVideoFrames > 0 {
      writer.endSession(atSourceTime: CMTime(value: emittedVideoFrames, timescale: targetFps))
    }

    await writer.finishWriting()

    if preFinishFailed {
      return (false, preFinishDetail)
    }
    if writer.status != .completed {
      return (false, formatFailureDetail("writer_finish", error: writer.error))
    }
    if reader.status == .failed {
      return (false, formatFailureDetail("reader_finish", error: reader.error))
    }
    if emittedVideoFrames <= 0 {
      return (false, "no_video_frames")
    }
    return (true, "ok")
  }
}
