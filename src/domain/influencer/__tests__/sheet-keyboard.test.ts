import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  DEFAULT_FOCUSED_INPUT_MARGIN_PT,
  DEFAULT_OVERLAY_FULLSCREEN_OFFSET_PT,
  DEFAULT_OVERLAY_SHEET_CLOSE_FALLBACK_PT,
  computeFocusedInputScrollOffset,
  computeKeyboardSheetMaxHeight,
  computeKeyboardSheetTopClearance,
  computeOverlaySheetCloseTranslateY,
} from '@/domain/influencer/sheet-keyboard';

const readRepoText = (relPath: string): Promise<string> =>
  (
    globalThis as unknown as {
      Bun: { file: (u: URL) => { text: () => Promise<string> } };
    }
  ).Bun.file(new URL(`../../../../${relPath}`, import.meta.url)).text();

describe('sheet-keyboard geometry helpers', () => {
  describe('computeFocusedInputScrollOffset', () => {
    it('scrolls the occluded iPhone 12 确认生成清单 prompt input into view with margin', () => {
      const offset = computeFocusedInputScrollOffset({
        inputTop: 448,
        inputHeight: 77,
        currentOffsetY: 70,
        viewportHeight: 225,
        contentHeight: 542,
      });

      expect(offset).not.toBeNull();
      expect(offset!).toBeGreaterThan(70);
      expect(offset!).toBeLessThanOrEqual(542 - 225);
      // Full input rect [448, 525] plus margin fits inside [offset, offset + 225].
      expect(448).toBeGreaterThanOrEqual(offset! + DEFAULT_FOCUSED_INPUT_MARGIN_PT);
      expect(525 + DEFAULT_FOCUSED_INPUT_MARGIN_PT).toBeLessThanOrEqual(offset! + 225);
    });

    it('returns null when the focused input is already comfortably visible', () => {
      const offset = computeFocusedInputScrollOffset({
        inputTop: 120,
        inputHeight: 44,
        currentOffsetY: 80,
        viewportHeight: 240,
        contentHeight: 540,
      });

      expect(offset).toBeNull();
    });

    it('scrolls up when the focused input lies above the current viewport', () => {
      const offset = computeFocusedInputScrollOffset({
        inputTop: 40,
        inputHeight: 44,
        currentOffsetY: 200,
        viewportHeight: 220,
        contentHeight: 560,
      });

      expect(offset).toBe(24);
    });

    it('scrolls further down when a multiline input grows in height', () => {
      const initialOffset = computeFocusedInputScrollOffset({
        inputTop: 448,
        inputHeight: 77,
        currentOffsetY: 70,
        viewportHeight: 225,
        contentHeight: 542,
      });
      expect(initialOffset).not.toBeNull();

      const grownOffset = computeFocusedInputScrollOffset({
        inputTop: 448,
        inputHeight: 112,
        currentOffsetY: initialOffset!,
        viewportHeight: 225,
        contentHeight: 577,
      });
      expect(grownOffset).not.toBeNull();
      expect(grownOffset!).toBeGreaterThan(initialOffset!);
      expect(448 + 112 + DEFAULT_FOCUSED_INPUT_MARGIN_PT).toBeLessThanOrEqual(grownOffset! + 225);
    });

    it('aligns oversized multiline input top into the viewport without oscillation', () => {
      const offset = computeFocusedInputScrollOffset({
        inputTop: 260,
        inputHeight: 260,
        currentOffsetY: 0,
        viewportHeight: 200,
        contentHeight: 600,
      });
      expect(offset).toBe(260);

      expect(
        computeFocusedInputScrollOffset({
          inputTop: 260,
          inputHeight: 260,
          currentOffsetY: 260,
          viewportHeight: 200,
          contentHeight: 600,
        }),
      ).toBeNull();
    });

    it('returns null when content fits in viewport or inputs are invalid', () => {
      expect(
        computeFocusedInputScrollOffset({
          inputTop: 100,
          inputHeight: 44,
          currentOffsetY: 0,
          viewportHeight: 300,
          contentHeight: 260,
        }),
      ).toBeNull();

      expect(
        computeFocusedInputScrollOffset({
          inputTop: Number.NaN,
          inputHeight: 44,
          currentOffsetY: 0,
          viewportHeight: 200,
          contentHeight: 500,
        }),
      ).toBeNull();

      expect(
        computeFocusedInputScrollOffset({
          inputTop: 10,
          inputHeight: 0,
          currentOffsetY: 0,
          viewportHeight: 200,
          contentHeight: 500,
        }),
      ).toBeNull();

      expect(
        computeFocusedInputScrollOffset({
          inputTop: -5,
          inputHeight: 44,
          currentOffsetY: 0,
          viewportHeight: 200,
          contentHeight: 500,
        }),
      ).toBeNull();
    });
  });

  describe('computeKeyboardSheetTopClearance & computeKeyboardSheetMaxHeight', () => {
    it('keeps a 12pt dismiss strip below OverlayHeader when already offset from window top', () => {
      expect(
        computeKeyboardSheetTopClearance({
          safeAreaTop: 47,
          containerWindowY: 107,
        }),
      ).toBe(12);

      expect(
        computeKeyboardSheetMaxHeight({
          backdropHeight: 408,
          safeAreaTop: 47,
          containerWindowY: 107,
        }),
      ).toBe(396);
    });

    it('clears the Dynamic Island and notch status bar for root-level modals and overlays', () => {
      expect(
        computeKeyboardSheetTopClearance({
          safeAreaTop: 59,
          containerWindowY: 0,
        }),
      ).toBe(67);

      expect(
        computeKeyboardSheetMaxHeight({
          backdropHeight: 508,
          safeAreaTop: 59,
          containerWindowY: 0,
        }),
      ).toBe(441);

      expect(
        computeKeyboardSheetTopClearance({
          safeAreaTop: 47,
          containerWindowY: 0,
        }),
      ).toBe(55);
    });

    it('never exceeds backdropHeight on small or invalid heights', () => {
      expect(
        computeKeyboardSheetMaxHeight({
          backdropHeight: 140,
          safeAreaTop: 59,
          containerWindowY: 0,
        }),
      ).toBe(140);

      expect(
        computeKeyboardSheetMaxHeight({
          backdropHeight: 0,
          safeAreaTop: 47,
          containerWindowY: 0,
        }),
      ).toBeNull();

      expect(
        computeKeyboardSheetMaxHeight({
          backdropHeight: Number.NaN,
          safeAreaTop: 47,
          containerWindowY: 0,
        }),
      ).toBeNull();
    });
  });

  describe('BottomSheetModal and StylingWorkbench keyboard contracts', () => {
    it('wires focused-input auto-scroll, keyboard-aware SafeAreaView edges, and single KeyboardAvoidingView', async () => {
      const [sheetSrc, workbenchSrc] = await Promise.all([
        readRepoText('src/components/ui/BottomSheetModal.tsx'),
        readModuleOrSplitSource('src/components/identity/StylingWorkbench.tsx'),
      ]);

      expect(sheetSrc).toContain('computeFocusedInputScrollOffset');
      expect(sheetSrc).toContain('computeKeyboardSheetMaxHeight');
      expect(sheetSrc).toContain('TextInput.State.currentlyFocusedInput');
      expect(sheetSrc).toContain('scrollView.scrollTo({ y: nextY, animated })');
      expect(sheetSrc).toContain('enabled={avoidKeyboard}');
      expect(sheetSrc).toContain('keyboardDismissMode="on-drag"');
      expect(sheetSrc).toContain('keyboardVisible\n            ? []\n            : [\'bottom\']');

      expect(workbenchSrc).toMatch(
        /title=\{t\('styling\.confirmSheetTitle'\)\}[\s\S]{0,120}presentation="overlay"[\s\S]{0,120}avoidKeyboard=\{false\}/,
      );
      expect(ZH_CN_MESSAGES['styling.confirmSheetTitle']).toBe('确认生成清单');
      expect(EN_MESSAGES['styling.confirmSheetTitle']).toBeTruthy();
      expect(EN_MESSAGES['styling.confirmSheetTitle']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    });

    it('decouples overlay backdrop opacity from non-fullscreen sheet cards and slides sheets fully off-screen on close', async () => {
      expect(computeOverlaySheetCloseTranslateY({ fullscreen: true, backdropHeight: 844 })).toBe(
        DEFAULT_OVERLAY_FULLSCREEN_OFFSET_PT,
      );
      expect(computeOverlaySheetCloseTranslateY({})).toBe(DEFAULT_OVERLAY_SHEET_CLOSE_FALLBACK_PT);
      expect(computeOverlaySheetCloseTranslateY({ backdropHeight: 0 })).toBe(
        DEFAULT_OVERLAY_SHEET_CLOSE_FALLBACK_PT,
      );
      expect(computeOverlaySheetCloseTranslateY({ backdropHeight: 320 })).toBe(
        DEFAULT_OVERLAY_SHEET_CLOSE_FALLBACK_PT,
      );
      expect(computeOverlaySheetCloseTranslateY({ backdropHeight: 844 })).toBe(844);

      const sheetSrc = await readRepoText('src/components/ui/BottomSheetModal.tsx');
      expect(sheetSrc).toContain('computeOverlaySheetCloseTranslateY');
      expect(sheetSrc).toContain("const useNativeDriver = Platform.OS !== 'web';");
      expect(sheetSrc).toMatch(
        /<View style=\{styles\.backdropContainer\}>\s*<Animated\.View\s*pointerEvents="none"\s*style=\{\[\s*StyleSheet\.absoluteFill,\s*props\.fullscreen \? styles\.backdropFull : styles\.backdropScrim,\s*presentation === 'overlay' && \{ opacity: backdropOpacity \},/,
      );
      expect(sheetSrc).toMatch(
        /props\.fullscreen \|\| reduceMotion\s*\?\s*\{\s*opacity:\s*backdropOpacity\s*\}\s*:\s*null/,
      );
      expect(sheetSrc).not.toContain('styles.backdrop,');
    });
  });
});
