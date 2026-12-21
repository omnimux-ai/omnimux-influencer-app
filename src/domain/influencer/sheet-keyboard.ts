export const DEFAULT_FOCUSED_INPUT_MARGIN_PT = 16;
export const DEFAULT_KEYBOARD_SHEET_MIN_DISMISS_PT = 12;
export const DEFAULT_KEYBOARD_STATUS_BAR_GAP_PT = 8;
export const DEFAULT_KEYBOARD_SHEET_MIN_HEIGHT_PT = 180;
export const DEFAULT_OVERLAY_SHEET_OPEN_OFFSET_PT = 48;
export const DEFAULT_OVERLAY_FULLSCREEN_OFFSET_PT = 24;
export const DEFAULT_OVERLAY_SHEET_CLOSE_FALLBACK_PT = 480;

export interface FocusedInputScrollParams {
  /** Y coordinate of the focused input relative to the ScrollView content origin. */
  inputTop: number;
  /** Rendered height of the focused input. */
  inputHeight: number;
  /** Current vertical scroll offset of the ScrollView. */
  currentOffsetY: number;
  /** Visible height of the ScrollView viewport. */
  viewportHeight: number;
  /** Total scrollable content height of the ScrollView. */
  contentHeight: number;
  /** Preferred breathing margin kept between the focused input and viewport edges. */
  margin?: number;
}

export interface KeyboardSheetTopClearanceParams {
  safeAreaTop: number;
  containerWindowY: number;
  minDismissStrip?: number;
  statusBarGap?: number;
}

export interface KeyboardSheetMaxHeightParams extends KeyboardSheetTopClearanceParams {
  backdropHeight: number;
  minSheetHeight?: number;
}

/**
 * Computes the minimal vertical ScrollView offset needed to keep a focused TextInput
 * comfortably visible without fighting manual scrolling when the field is already in view.
 */
export function computeFocusedInputScrollOffset(params: FocusedInputScrollParams): number | null {
  const { inputTop, inputHeight, currentOffsetY, viewportHeight, contentHeight } = params;
  if (
    !Number.isFinite(inputTop) ||
    !Number.isFinite(inputHeight) ||
    !Number.isFinite(currentOffsetY) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(contentHeight)
  ) {
    return null;
  }
  if (viewportHeight <= 0 || contentHeight <= 0 || inputHeight <= 0 || inputTop < 0) {
    return null;
  }

  const maxScrollY = Math.max(0, contentHeight - viewportHeight);
  if (maxScrollY <= 0) {
    return null;
  }

  const safeCurrent = Math.min(Math.max(0, currentOffsetY), maxScrollY);
  let target: number;

  if (inputHeight < viewportHeight) {
    const requestedMargin =
      params.margin !== undefined && Number.isFinite(params.margin)
        ? Math.max(0, params.margin)
        : DEFAULT_FOCUSED_INPUT_MARGIN_PT;
    // Cap edge margin to half the spare viewport height so revealing the bottom edge never clips the top.
    const pad = Math.min(requestedMargin, Math.max(0, (viewportHeight - inputHeight) / 2));
    const inputBottom = inputTop + inputHeight;

    if (inputBottom + pad > safeCurrent + viewportHeight) {
      target = inputBottom + pad - viewportHeight;
    } else if (inputTop - pad < safeCurrent) {
      target = inputTop - pad;
    } else {
      return null;
    }
  } else {
    if (inputTop >= safeCurrent && inputTop <= safeCurrent + 8) {
      return null;
    }
    target = inputTop;
  }

  const clamped = Math.min(Math.max(0, target), maxScrollY);
  if (Math.abs(clamped - safeCurrent) < 1) {
    return null;
  }
  return Math.round(clamped);
}

/**
 * Computes how much top strip to reserve above an auto-sized sheet while the keyboard is visible.
 * Clears the status bar/Dynamic Island for root overlays and keeps a minimal dismiss strip below headers.
 */
export function computeKeyboardSheetTopClearance(params: KeyboardSheetTopClearanceParams): number {
  const safeTop = Number.isFinite(params.safeAreaTop) ? Math.max(0, params.safeAreaTop) : 0;
  const containerY = Number.isFinite(params.containerWindowY)
    ? Math.max(0, params.containerWindowY)
    : 0;
  const minStrip =
    params.minDismissStrip !== undefined && Number.isFinite(params.minDismissStrip)
      ? Math.max(0, params.minDismissStrip)
      : DEFAULT_KEYBOARD_SHEET_MIN_DISMISS_PT;
  const statusBarGap =
    params.statusBarGap !== undefined && Number.isFinite(params.statusBarGap)
      ? Math.max(0, params.statusBarGap)
      : DEFAULT_KEYBOARD_STATUS_BAR_GAP_PT;

  return Math.round(Math.max(minStrip, safeTop + statusBarGap - containerY));
}

/**
 * Computes the maximum height of an auto-sized sheet while the soft keyboard is visible.
 */
export function computeKeyboardSheetMaxHeight(
  params: KeyboardSheetMaxHeightParams,
): number | null {
  const { backdropHeight } = params;
  if (!Number.isFinite(backdropHeight) || backdropHeight <= 0) {
    return null;
  }
  const minHeight =
    params.minSheetHeight !== undefined && Number.isFinite(params.minSheetHeight)
      ? Math.max(0, params.minSheetHeight)
      : DEFAULT_KEYBOARD_SHEET_MIN_HEIGHT_PT;
  const topClearance = computeKeyboardSheetTopClearance(params);
  return Math.round(Math.max(Math.min(minHeight, backdropHeight), backdropHeight - topClearance));
}

/**
 * Computes the exit translateY distance for overlay sheets so opaque bottom cards
 * slide fully off-screen without fading into underlying controls.
 */
export function computeOverlaySheetCloseTranslateY(params: {
  fullscreen?: boolean;
  backdropHeight?: number;
}): number {
  if (params.fullscreen) {
    return DEFAULT_OVERLAY_FULLSCREEN_OFFSET_PT;
  }
  const height =
    typeof params.backdropHeight === 'number' &&
    Number.isFinite(params.backdropHeight) &&
    params.backdropHeight > 0
      ? Math.round(params.backdropHeight)
      : 0;
  return Math.max(height, DEFAULT_OVERLAY_SHEET_CLOSE_FALLBACK_PT);
}
