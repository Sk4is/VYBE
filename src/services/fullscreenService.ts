export interface FullscreenDocumentLike {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  documentElement?: FullscreenElementLike;
  exitFullscreen?: () => Promise<void> | void;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export interface FullscreenElementLike {
  requestFullscreen?: (options?: FullscreenOptions) => Promise<void>;
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export interface FullscreenChromeState {
  hideTopBar: boolean;
  hideDesktopSidePanels: boolean;
  showExitButton: boolean;
}

export function getFullscreenElement(
  doc: FullscreenDocumentLike | null | undefined = typeof document !== 'undefined'
    ? (document as unknown as FullscreenDocumentLike)
    : null
): Element | null {
  if (!doc) return null;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function supportsNativeFullscreen(
  doc: FullscreenDocumentLike | null | undefined = typeof document !== 'undefined'
    ? (document as unknown as FullscreenDocumentLike)
    : null,
  targetEl?: FullscreenElementLike | null
): boolean {
  if (!doc) return false;
  const el = targetEl ?? doc.documentElement;
  if (!el) return false;

  if (typeof el.requestFullscreen === 'function') {
    return doc.fullscreenEnabled !== false;
  }
  if (typeof el.webkitRequestFullscreen === 'function') {
    return doc.webkitFullscreenEnabled !== false;
  }
  return false;
}

export async function requestImmersiveNativeFullscreen(
  targetEl?: FullscreenElementLike | null,
  doc: FullscreenDocumentLike | null | undefined = typeof document !== 'undefined'
    ? (document as unknown as FullscreenDocumentLike)
    : null
): Promise<boolean> {
  if (!doc) return false;
  const el = targetEl ?? doc.documentElement;
  if (!el || !supportsNativeFullscreen(doc, el)) {
    return false;
  }

  if (typeof el.requestFullscreen === 'function') {
    try {
      await el.requestFullscreen({ navigationUI: 'hide' });
      return true;
    } catch {
      try {
        await el.requestFullscreen();
        return true;
      } catch {
        return false;
      }
    }
  }

  if (typeof el.webkitRequestFullscreen === 'function') {
    try {
      await el.webkitRequestFullscreen();
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function exitNativeFullscreen(
  doc: FullscreenDocumentLike | null | undefined = typeof document !== 'undefined'
    ? (document as unknown as FullscreenDocumentLike)
    : null
): Promise<boolean> {
  if (!doc || !getFullscreenElement(doc)) {
    return false;
  }

  if (typeof doc.exitFullscreen === 'function') {
    try {
      await doc.exitFullscreen();
      return true;
    } catch {
      return false;
    }
  }

  if (typeof doc.webkitExitFullscreen === 'function') {
    try {
      await doc.webkitExitFullscreen();
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function computeFullscreenChromeState(params: {
  isFullscreenActive: boolean;
  isUiHidden: boolean;
}): FullscreenChromeState {
  return {
    hideTopBar: params.isFullscreenActive || params.isUiHidden,
    hideDesktopSidePanels: params.isFullscreenActive,
    showExitButton: params.isFullscreenActive,
  };
}

export function shouldAutoExitFullscreen(params: {
  isFullscreenActive: boolean;
  isImmersivePlayerView: boolean;
  isEditingLayout: boolean;
}): boolean {
  return (
    params.isFullscreenActive &&
    (!params.isImmersivePlayerView || params.isEditingLayout)
  );
}
