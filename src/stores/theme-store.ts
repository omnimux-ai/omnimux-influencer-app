import { create } from 'zustand';
import {
  DEFAULT_THEME_ACCENT_ID,
  type ThemeAccentId,
} from '@/domain/influencer/theme-accent';
import { loadThemeAccent, saveThemeAccent } from '@/services/storage/theme-storage';

interface ThemeState {
  accentId: ThemeAccentId;
  hydrated: boolean;
  hydrateThemeAccent: () => Promise<void>;
  setAccentId: (accentId: ThemeAccentId) => void;
}

let hydratePromise: Promise<void> | null = null;
let userMutatedBeforeHydrate = false;

export const useThemeStore = create<ThemeState>((set, get) => ({
  accentId: DEFAULT_THEME_ACCENT_ID,
  hydrated: false,

  async hydrateThemeAccent() {
    if (get().hydrated) return;
    if (!hydratePromise) {
      hydratePromise = loadThemeAccent()
        .then((storedId) => {
          set((state) => ({
            hydrated: true,
            accentId: userMutatedBeforeHydrate ? state.accentId : storedId,
          }));
        })
        .finally(() => {
          hydratePromise = null;
        });
    }
    await hydratePromise;
  },

  setAccentId(accentId) {
    userMutatedBeforeHydrate = true;
    set({ accentId, hydrated: true });
    void saveThemeAccent(accentId);
  },
}));
