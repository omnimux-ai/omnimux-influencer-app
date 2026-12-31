import AuthenticationServices
import ExpoModulesCore
import Foundation
import UIKit

public final class StarmiroAppleAuthModule: Module {
  private let coordinator = AppleSignInCoordinator()

  public func definition() -> ModuleDefinition {
    Name("StarmiroAppleAuth")

    Function("isAvailable") { () -> Bool in
      return true
    }

    AsyncFunction("signIn") { (nonceHash: String) async throws -> [String: Any] in
      return try await self.coordinator.signIn(nonceHash: nonceHash)
    }

    AsyncFunction("cancelPending") { () async -> Void in
      await self.coordinator.cancelPending()
    }
  }
}

@MainActor
private final class AppleSignInCoordinator {
  private var activeSession: AppleSignInSession?
  private var activeController: ASAuthorizationController?
  private var timeoutTask: Task<Void, Never>?

  nonisolated init() {}

  func cancelPending() {
    timeoutTask?.cancel()
    timeoutTask = nil
    activeSession?.cancel(reason: "cancelled")
  }

  func signIn(nonceHash: String) async throws -> [String: Any] {
    if activeSession != nil || activeController != nil {
      throw NSError(
        domain: "StarmiroAppleAuth",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Apple authorization already in progress"]
      )
    }

    return try await withCheckedThrowingContinuation { continuation in
      let provider = ASAuthorizationAppleIDProvider()
      let request = provider.createRequest()
      request.requestedScopes = [.fullName, .email]
      let trimmedNonce = nonceHash.trimmingCharacters(in: .whitespacesAndNewlines)
      if !trimmedNonce.isEmpty {
        request.nonce = trimmedNonce
      }

      let controller = ASAuthorizationController(authorizationRequests: [request])
      let session = AppleSignInSession(continuation: continuation) { [weak self] in
        self?.timeoutTask?.cancel()
        self?.timeoutTask = nil
        self?.activeSession = nil
        self?.activeController = nil
      }

      self.activeSession = session
      self.activeController = controller
      controller.delegate = session
      controller.presentationContextProvider = session
      self.timeoutTask = Task { @MainActor [weak self, weak session] in
        try? await Task.sleep(nanoseconds: 120_000_000_000)
        guard !Task.isCancelled else { return }
        session?.cancel(reason: "timeout")
        if self?.activeSession === session {
          self?.activeSession = nil
          self?.activeController = nil
          self?.timeoutTask = nil
        }
      }
      controller.performRequests()
    }
  }
}

@MainActor
private final class AppleSignInSession: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
  private var continuation: CheckedContinuation<[String: Any], Error>?
  private let onCleanup: () -> Void
  private var completed = false

  init(
    continuation: CheckedContinuation<[String: Any], Error>,
    onCleanup: @escaping () -> Void
  ) {
    self.continuation = continuation
    self.onCleanup = onCleanup
    super.init()
  }

  func cancel(reason: String) {
    if reason == "timeout" {
      finish(
        with: .failure(
          NSError(
            domain: "StarmiroAppleAuth",
            code: 4,
            userInfo: [NSLocalizedDescriptionKey: "Apple authorization timed out"]
          )
        )
      )
      return
    }
    finish(with: .success(["status": "cancelled"]))
  }

  private func finish(with result: Result<[String: Any], Error>) {
    guard !completed else { return }
    completed = true
    let pending = continuation
    continuation = nil
    onCleanup()
    pending?.resume(with: result)
  }

  func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let activeScene = scenes.first { $0.activationState == .foregroundActive }
    if let keyWindow = activeScene?.windows.first(where: { $0.isKeyWindow }) {
      return keyWindow
    }
    if let window = activeScene?.windows.first {
      return window
    }
    for scene in scenes {
      if let keyWindow = scene.windows.first(where: { $0.isKeyWindow }) {
        return keyWindow
      }
      if let window = scene.windows.first {
        return window
      }
    }
    return UIWindow()
  }

  func authorizationController(
    controller: ASAuthorizationController,
    didCompleteWithAuthorization authorization: ASAuthorization
  ) {
    guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
      finish(
        with: .failure(
          NSError(
            domain: "StarmiroAppleAuth",
            code: 2,
            userInfo: [NSLocalizedDescriptionKey: "Invalid Apple identity token"]
          )
        )
      )
      return
    }
    guard
      let tokenData = credential.identityToken,
      let identityToken = String(data: tokenData, encoding: .utf8),
      !identityToken.isEmpty
    else {
      finish(
        with: .failure(
          NSError(
            domain: "StarmiroAppleAuth",
            code: 3,
            userInfo: [NSLocalizedDescriptionKey: "Missing Apple identity token"]
          )
        )
      )
      return
    }

    var payload: [String: Any] = [
      "status": "authorized",
      "identityToken": identityToken,
      "user": credential.user,
    ]
    if
      let codeData = credential.authorizationCode,
      let authorizationCode = String(data: codeData, encoding: .utf8),
      !authorizationCode.isEmpty
    {
      payload["authorizationCode"] = authorizationCode
    }
    if let fullName = credential.fullName {
      let formatter = PersonNameComponentsFormatter()
      formatter.style = .default
      let formatted = formatter.string(from: fullName).trimmingCharacters(in: .whitespacesAndNewlines)
      if !formatted.isEmpty {
        payload["fullName"] = formatted
      }
    }
    finish(with: .success(payload))
  }

  func authorizationController(
    controller: ASAuthorizationController,
    didCompleteWithError error: Error
  ) {
    if let authError = error as? ASAuthorizationError, authError.code == .canceled {
      finish(with: .success(["status": "cancelled"]))
      return
    }
    finish(with: .failure(error))
  }
}
