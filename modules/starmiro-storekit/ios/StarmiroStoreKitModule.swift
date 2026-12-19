import ExpoModulesCore
import Foundation
import StoreKit

public final class StarmiroStoreKitModule: Module {
  private var updateTask: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("StarmiroStoreKit")
    Events("onTransactionUpdate")

    Function("isAvailable") { () -> Bool in
      if #available(iOS 15.0, *) {
        return true
      }
      return false
    }

    AsyncFunction("fetchProducts") { (productIds: [String]) async throws -> [[String: Any]] in
      guard #available(iOS 15.0, *) else {
        return []
      }
      let uniqueIds = Array(Set(productIds.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }))
      guard !uniqueIds.isEmpty else {
        return []
      }
      let products = try await Product.products(for: uniqueIds)
      return products.map { Self.serializeProduct($0) }
    }

    AsyncFunction("purchase") { (productId: String, appAccountToken: String) async throws -> [String: Any] in
      guard #available(iOS 15.0, *) else {
        throw NSError(domain: "StarmiroStoreKit", code: 1, userInfo: [NSLocalizedDescriptionKey: "StoreKit 2 requires iOS 15 or newer"])
      }
      let products = try await Product.products(for: [productId])
      guard let product = products.first else {
        throw NSError(domain: "StarmiroStoreKit", code: 2, userInfo: [NSLocalizedDescriptionKey: "Product not found in App Store"])
      }
      var options: Set<Product.PurchaseOption> = []
      if let uuid = UUID(uuidString: appAccountToken.trimmingCharacters(in: .whitespacesAndNewlines)) {
        options.insert(.appAccountToken(uuid))
      }
      let result = try await product.purchase(options: options)
      switch result {
      case .success(let verification):
        switch verification {
        case .verified(let transaction):
          // Do NOT call transaction.finish() here; caller finishes only after
          // the server verifies and fulfills the signed JWS payload.
          return [
            "status": "verified",
            "transactionId": String(transaction.id),
            "originalTransactionId": String(transaction.originalID),
            "productId": transaction.productID,
            "jwsRepresentation": verification.jwsRepresentation,
          ]
        case .unverified(_, let verifyError):
          throw NSError(
            domain: "StarmiroStoreKit",
            code: 3,
            userInfo: [NSLocalizedDescriptionKey: "Transaction verification failed: \(verifyError.localizedDescription)"]
          )
        }
      case .userCancelled:
        return ["status": "cancelled"]
      case .pending:
        return ["status": "pending"]
      @unknown default:
        return ["status": "unknown"]
      }
    }

    AsyncFunction("finishTransaction") { (transactionId: String) async -> Bool in
      guard #available(iOS 15.0, *), let targetId = UInt64(transactionId) else {
        return false
      }
      for await entitlement in Transaction.unfinished {
        if case .verified(let tx) = entitlement, tx.id == targetId {
          await tx.finish()
          return true
        }
      }
      for await entitlement in Transaction.currentEntitlements {
        if case .verified(let tx) = entitlement, tx.id == targetId {
          await tx.finish()
          return true
        }
      }
      return false
    }

    AsyncFunction("restorePurchases") { () async throws -> [[String: Any]] in
      guard #available(iOS 15.0, *) else {
        return []
      }
      try await AppStore.sync()
      var collected: [[String: Any]] = []
      var seenIds = Set<String>()
      for await result in Transaction.currentEntitlements {
        if case .verified(let tx) = result {
          let tid = String(tx.id)
          if seenIds.insert(tid).inserted {
            collected.append([
              "transactionId": tid,
              "originalTransactionId": String(tx.originalID),
              "productId": tx.productID,
              "jwsRepresentation": result.jwsRepresentation,
            ])
          }
        }
      }
      for await result in Transaction.unfinished {
        if case .verified(let tx) = result {
          let tid = String(tx.id)
          if seenIds.insert(tid).inserted {
            collected.append([
              "transactionId": tid,
              "originalTransactionId": String(tx.originalID),
              "productId": tx.productID,
              "jwsRepresentation": result.jwsRepresentation,
            ])
          }
        }
      }
      return collected
    }

    OnStartObserving {
      guard #available(iOS 15.0, *) else { return }
      self.updateTask?.cancel()
      self.updateTask = Task { [weak self] in
        for await result in Transaction.updates {
          guard case .verified(let tx) = result else { continue }
          self?.sendEvent("onTransactionUpdate", [
            "transactionId": String(tx.id),
            "originalTransactionId": String(tx.originalID),
            "productId": tx.productID,
            "jwsRepresentation": result.jwsRepresentation,
          ])
        }
      }
    }

    OnStopObserving {
      self.updateTask?.cancel()
      self.updateTask = nil
    }
  }

  @available(iOS 15.0, *)
  private static func serializeProduct(_ product: Product) -> [String: Any] {
    var payload: [String: Any] = [
      "id": product.id,
      "displayName": product.displayName,
      "description": product.description,
      "displayPrice": product.displayPrice,
      "price": NSDecimalNumber(decimal: product.price).doubleValue,
      "currencyCode": product.priceFormatStyle.currencyCode,
      "type": String(describing: product.type),
    ]
    if let intro = product.subscription?.introductoryOffer {
      payload["introOffer"] = [
        "displayPrice": intro.displayPrice,
        "periodValue": intro.period.value,
        "periodUnit": String(describing: intro.period.unit),
        "paymentMode": String(describing: intro.paymentMode),
      ]
    }
    return payload
  }
}
