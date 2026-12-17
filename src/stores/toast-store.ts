import { create } from 'zustand';

export type ToastTone = 'info' | 'success' | 'error';

interface ToastState {
  current: { id: number; message: string; tone: ToastTone } | null;
  modalHostCount: number;
  show: (message: string, tone?: ToastTone) => void;
  clear: () => void;
  registerModalToastHost: () => void;
  unregisterModalToastHost: () => void;
}

let timerId: ReturnType<typeof setTimeout> | null = null;

export const useToastStore = create<ToastState>((set) => ({
  current: null,
  modalHostCount: 0,
  show(message, tone = 'info') {
    if (timerId) clearTimeout(timerId);
    const id = Date.now();
    set({ current: { id, message, tone } });
    timerId = setTimeout(() => {
      set((state) => (state.current?.id === id ? { current: null } : state));
    }, 2800);
  },
  clear() {
    if (timerId) clearTimeout(timerId);
    set({ current: null });
  },
  registerModalToastHost() {
    set((state) => ({ modalHostCount: state.modalHostCount + 1 }));
  },
  unregisterModalToastHost() {
    set((state) => ({ modalHostCount: Math.max(0, state.modalHostCount - 1) }));
  },
}));
