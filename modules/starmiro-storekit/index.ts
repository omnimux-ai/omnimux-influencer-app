import { EventEmitter, requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import { Platform } from 'react-native';

export interface StoreKitIntroOffer {
  displayPrice: string;
  periodValue: number;
  periodUnit: string;
  paymentMode: string;
}

export interface StoreKitProduct {
  id: string;
  displayName: string;
  description: string;
  displayPrice: string;
  price: number;
  currencyCode: string;
  type: string;
  introOffer?: StoreKitIntroOffer;
}

export interface StoreKitTransactionPayload {
  transactionId: string;
  originalTransactionId: string;
  productId: string;
  jwsRepresentation: string;
}

export type StoreKitPurchaseResult =
  | ({ status: 'verified' } & StoreKitTransactionPayload)
  | { status: 'cancelled' | 'pending' | 'unknown' };

interface NativeStarmiroStoreKit {
  isAvailable(): boolean;
  fetchProducts(productIds: string[]): Promise<StoreKitProduct[]>;
  purchase(productId: string, appAccountToken: string): Promise<StoreKitPurchaseResult>;
  finishTransaction(transactionId: string): Promise<boolean>;
  getUnfinishedTransactions?: () => Promise<StoreKitTransactionPayload[]>;
  restorePurchases(): Promise<StoreKitTransactionPayload[]>;
}

function getNativeModule(): NativeStarmiroStoreKit | null {
  if (Platform.OS !== 'ios') {
    return null;
  }
  try {
    return requireOptionalNativeModule<NativeStarmiroStoreKit>('StarmiroStoreKit');
  } catch {
    return null;
  }
}

export const StarmiroStoreKit = {
  isNativeAvailable(): boolean {
    const mod = getNativeModule();
    if (!mod) return false;
    try {
      return Boolean(mod.isAvailable());
    } catch {
      return false;
    }
  },

  async fetchProducts(productIds: string[]): Promise<StoreKitProduct[]> {
    const mod = getNativeModule();
    if (!mod) return [];
    return mod.fetchProducts(productIds);
  },

  async purchase(productId: string, appAccountToken: string): Promise<StoreKitPurchaseResult> {
    const mod = getNativeModule();
    if (!mod) {
      throw new Error('当前环境不支持 Apple 内购，请在真机或 TestFlight 安装包中使用');
    }
    return mod.purchase(productId, appAccountToken);
  },

  async finishTransaction(transactionId: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod) return false;
    return mod.finishTransaction(transactionId);
  },

  async getUnfinishedTransactions(): Promise<StoreKitTransactionPayload[]> {
    const mod = getNativeModule();
    if (!mod || typeof mod.getUnfinishedTransactions !== 'function') return [];
    return mod.getUnfinishedTransactions();
  },

  async restorePurchases(): Promise<StoreKitTransactionPayload[]> {
    const mod = getNativeModule();
    if (!mod) return [];
    return mod.restorePurchases();
  },

  addTransactionUpdateListener(
    listener: (payload: StoreKitTransactionPayload) => void,
  ): EventSubscription | null {
    const mod = getNativeModule();
    if (!mod) return null;
    try {
      const emitter = new EventEmitter<Record<string, (p: StoreKitTransactionPayload) => void>>(
        mod as unknown as ConstructorParameters<typeof EventEmitter>[0],
      );
      return emitter.addListener('onTransactionUpdate', listener);
    } catch (error) {
      console.warn(
        '[starmiro-storekit] failed to attach onTransactionUpdate listener',
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  },
};
