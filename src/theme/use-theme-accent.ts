import {
  resolveThemeAccentPalette,
  type ThemeAccentPalette,
} from '@/domain/influencer/theme-accent';
import { useThemeStore } from '@/stores/theme-store';

export function useThemeAccent(): ThemeAccentPalette {
  const accentId = useThemeStore((s) => s.accentId);
  return resolveThemeAccentPalette(accentId);
}
