import ExpoModulesCore
import Foundation
import UIKit

#if canImport(WechatOpenSDK)
import WechatOpenSDK
#endif

public final class StarmiroWeChatAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    #if canImport(WechatOpenSDK)
    return MainActor.assumeIsolated {
      WXApi.handleOpen(url, delegate: WeChatAuthCoordinator.shared)
    }
    #else
    return false
    #endif
  }

  public func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    #if canImport(WechatOpenSDK)
    return MainActor.assumeIsolated {
      WXApi.handleOpenUniversalLink(userActivity, delegate: WeChatAuthCoordinator.shared)
    }
    #else
    return false
    #endif
  }

  public func applicationDidBecomeActive(_ application: UIApplication) {
    #if canImport(WechatOpenSDK)
    MainActor.assumeIsolated {
      WeChatAuthCoordinator.shared.scheduleStaleCancellationAfterForeground()
    }
    #endif
  }
}

public final class StarmiroWeChatAuthModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StarmiroWeChatAuth")

    Function("isSdkLinked") { () -> Bool in
      #if canImport(WechatOpenSDK)
      return true
      #else
      return false
      #endif
    }

    AsyncFunction("canAuthorize") { (appId: String, universalLink: String) async -> Bool in
      return await WeChatAuthCoordinator.shared.canAuthorize(appId: appId, universalLink: universalLink)
    }

    AsyncFunction("cancelPendingAuth") { () async -> Void in
      await WeChatAuthCoordinator.shared.cancelPending()
    }

    AsyncFunction("authorize") { (appId: String, universalLink: String, state: String) async throws -> [String: Any] in
      return try await WeChatAuthCoordinator.shared.authorize(
        appId: appId,
        universalLink: universalLink,
        state: state
      )
    }
  }
}

@MainActor
private final class WeChatAuthCoordinator: NSObject {
  static let shared = WeChatAuthCoordinator()

  #if canImport(WechatOpenSDK)
  private var registeredAppId: String?
  private var registeredUniversalLink: String?
  private var continuation: CheckedContinuation<[String: Any], Error>?
  private var pendingAttemptId: UUID?
  private var pendingState: String?
  private var timeoutTask: Task<Void, Never>?
  private var foregroundCancelTask: Task<Void, Never>?
  #endif

  nonisolated override init() {
    super.init()
  }

  #if canImport(WechatOpenSDK)
  private func registerIfNeeded(appId: String, universalLink: String) -> Bool {
    let trimmedAppId = appId.trimmingCharacters(in: .whitespacesAndNewlines)
    let trimmedLink = universalLink.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmedAppId.isEmpty, !trimmedLink.isEmpty else {
      return false
    }
    if registeredAppId == trimmedAppId && registeredUniversalLink == trimmedLink {
      return true
    }
    let ok = WXApi.registerApp(trimmedAppId, universalLink: trimmedLink)
    if ok {
      registeredAppId = trimmedAppId
      registeredUniversalLink = trimmedLink
    }
    return ok
  }

  private func finishPending(attemptId: UUID, result: Result<[String: Any], Error>) {
    guard pendingAttemptId == attemptId, let pending = continuation else { return }
    continuation = nil
    pendingAttemptId = nil
    pendingState = nil
    timeoutTask?.cancel()
    timeoutTask = nil
    foregroundCancelTask?.cancel()
    foregroundCancelTask = nil
    pending.resume(with: result)
  }

  func scheduleStaleCancellationAfterForeground() {
    guard let attemptId = pendingAttemptId else { return }
    foregroundCancelTask?.cancel()
    foregroundCancelTask = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: 1_500_000_000)
      guard !Task.isCancelled else { return }
      self?.finishPending(attemptId: attemptId, result: .success(["status": "cancelled"]))
    }
  }
  #endif

  func canAuthorize(appId: String, universalLink: String) -> Bool {
    #if canImport(WechatOpenSDK)
    guard registerIfNeeded(appId: appId, universalLink: universalLink) else {
      return false
    }
    return WXApi.isWXAppInstalled()
    #else
    return false
    #endif
  }

  func cancelPending() {
    #if canImport(WechatOpenSDK)
    guard let attemptId = pendingAttemptId else { return }
    finishPending(attemptId: attemptId, result: .success(["status": "cancelled"]))
    #endif
  }

  func authorize(appId: String, universalLink: String, state: String) async throws -> [String: Any] {
    #if canImport(WechatOpenSDK)
    let trimmedState = state.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmedState.isEmpty else {
      throw NSError(
        domain: "StarmiroWeChatAuth",
        code: 6,
        userInfo: [NSLocalizedDescriptionKey: "Missing WeChat authorization state"]
      )
    }
    guard continuation == nil else {
      throw NSError(
        domain: "StarmiroWeChatAuth",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "WeChat authorization already in progress"]
      )
    }
    guard registerIfNeeded(appId: appId, universalLink: universalLink) else {
      throw NSError(
        domain: "StarmiroWeChatAuth",
        code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Failed to register WeChat OpenSDK"]
      )
    }
    guard WXApi.isWXAppInstalled() else {
      throw NSError(
        domain: "StarmiroWeChatAuth",
        code: 3,
        userInfo: [NSLocalizedDescriptionKey: "WeChat app is not installed"]
      )
    }

    let attemptId = UUID()
    return try await withCheckedThrowingContinuation { pending in
      self.continuation = pending
      self.pendingAttemptId = attemptId
      self.pendingState = trimmedState
      self.timeoutTask = Task { @MainActor [weak self] in
        try? await Task.sleep(nanoseconds: 120_000_000_000)
        guard !Task.isCancelled else { return }
        self?.finishPending(
          attemptId: attemptId,
          result: .failure(
            NSError(
              domain: "StarmiroWeChatAuth",
              code: 7,
              userInfo: [NSLocalizedDescriptionKey: "WeChat authorization timed out"]
            )
          )
        )
      }
      let req = SendAuthReq()
      req.scope = "snsapi_userinfo"
      req.state = trimmedState
      WXApi.send(req) { [weak self] sent in
        Task { @MainActor in
          guard let self, !sent else { return }
          self.finishPending(
            attemptId: attemptId,
            result: .failure(
              NSError(
                domain: "StarmiroWeChatAuth",
                code: 4,
                userInfo: [NSLocalizedDescriptionKey: "Failed to open WeChat authorization"]
              )
            )
          )
        }
      }
    }
    #else
    throw NSError(
      domain: "StarmiroWeChatAuth",
      code: 100,
      userInfo: [NSLocalizedDescriptionKey: "WeChat OpenSDK is not linked in this build"]
    )
    #endif
  }
}

#if canImport(WechatOpenSDK)
extension WeChatAuthCoordinator: WXApiDelegate {
  nonisolated public func onResp(_ resp: BaseResp) {
    guard let authResp = resp as? SendAuthResp else { return }
    let errCode = authResp.errCode
    let code = authResp.code ?? ""
    let state = authResp.state ?? ""
    let errStr = authResp.errStr ?? ""
    Task { @MainActor in
      guard let attemptId = self.pendingAttemptId, let expectedState = self.pendingState else {
        return
      }
      if errCode == WXSuccess.rawValue {
        guard !state.isEmpty, state == expectedState else {
          return
        }
        guard !code.isEmpty else {
          self.finishPending(
            attemptId: attemptId,
            result: .failure(
              NSError(
                domain: "StarmiroWeChatAuth",
                code: 5,
                userInfo: [NSLocalizedDescriptionKey: "Missing WeChat authorization code"]
              )
            )
          )
          return
        }
        self.finishPending(
          attemptId: attemptId,
          result: .success([
            "status": "authorized",
            "code": code,
            "state": state,
          ])
        )
        return
      }
      if !state.isEmpty && state != expectedState {
        return
      }
      if errCode == WXErrCodeUserCancel.rawValue {
        self.finishPending(attemptId: attemptId, result: .success(["status": "cancelled"]))
        return
      }
      if errCode == WXErrCodeAuthDeny.rawValue {
        self.finishPending(attemptId: attemptId, result: .success(["status": "denied"]))
        return
      }
      self.finishPending(
        attemptId: attemptId,
        result: .failure(
          NSError(
            domain: "StarmiroWeChatAuth",
            code: Int(errCode),
            userInfo: [
              NSLocalizedDescriptionKey: errStr.isEmpty ? "WeChat authorization failed" : errStr
            ]
          )
        )
      )
    }
  }
}
#endif
