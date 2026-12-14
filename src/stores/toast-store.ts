import { create } from 'zustand';

export type ToastTone = 'info' | 'success' | 'error';

interface ToastState {
  current: { id: number; message: string; tone: ToastTone } | null;
  show: (message: string, tone?: ToastTone) => void;
  clear: () => void;
}

let timerId: ReturnType<typeof setTimeout> | null = null;

export const useToastStore = create<ToastState>((set) => ({
  current: null,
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
}));
