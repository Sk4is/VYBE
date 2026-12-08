import { useEffect, useState } from 'react';
import { LayoutModuleId, LayoutPresetId, PanelGeometry } from '../types/music';

export type ResponsiveTier =
  | 'mobile'
  | 'narrow'
  | 'compact'
  | 'medium'
  | 'wide';

export interface ResponsiveViewportProfile {
  tier: ResponsiveTier;
  widthBucket: number;
  heightBucket: number;
  width: number;
  height: number;
  isPortrait: boolean;
  isTallPortrait: boolean;
  isShortViewport: boolean;
  isShortLandscape: boolean;
  hasFinePointer: boolean;
  isMobileViewport: boolean;
}

export function detectFinePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  const hasCoarseOnly =
    window.matchMedia('(pointer: coarse)').matches &&
    !window.matchMedia('(any-pointer: fine)').matches;
  return !hasCoarseOnly;
}

export function computeIsMobileViewport(
  width: number,
  hasFinePointer: boolean
): boolean {
  if (width < 600) return true;
  if (width < 768 && !hasFinePointer) return true;
  return false;
}

export function computeResponsiveViewportProfile(
  width: number,
  height: number,
  hasFinePointer: boolean
): ResponsiveViewportProfile {
  const isMobileViewport = computeIsMobileViewport(width, hasFinePointer);
  let tier: ResponsiveTier;
  if (isMobileViewport) {
    tier = 'mobile';
  } else if (width < 800) {
    tier = 'narrow';
  } else if (width < 1100) {
    tier = 'compact';
  } else if (width < 1440) {
    tier = 'medium';
  } else {
    tier = 'wide';
  }

  const isPortrait = height > width;
  const isTallPortrait = isPortrait && height >= 1100;
  const isShortViewport = height <= 760;
  const isShortLandscape = height <= 500 && width < 1024;

  // Coarse buckets for React re-render stability while resizing;
  // components still read live CSS %/vw/dvh + ResizeObserver cleanly.
  const widthBucket =
    width < 600
      ? 500
      : width < 680
        ? 640
        : width < 800
          ? 720
          : width < 960
            ? 880
            : width < 1100
              ? 1000
              : width < 1200
                ? 1140
                : width < 1260
                  ? 1220
                  : width < 1440
                    ? 1360
                    : 1600;

  const heightBucket =
    height <= 500
      ? 480
      : height <= 680
        ? 640
        : height <= 760
          ? 720
          : height <= 1100
            ? 960
            : height <= 1600
              ? 1300
              : 2000;

  return {
    tier,
    widthBucket,
    heightBucket,
    width,
    height,
    isPortrait,
    isTallPortrait,
    isShortViewport,
    isShortLandscape,
    hasFinePointer,
    isMobileViewport,
  };
}

export function useResponsiveViewport(): ResponsiveViewportProfile {
  const [profile, setProfile] = useState<ResponsiveViewportProfile>(() => {
    if (typeof window === 'undefined') {
      return computeResponsiveViewportProfile(1440, 900, true);
    }
    return computeResponsiveViewportProfile(
      window.innerWidth,
      window.innerHeight,
      detectFinePointer()
    );
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId: number | null = null;

    const update = () => {
      rafId = null;
      const next = computeResponsiveViewportProfile(
        window.innerWidth,
        window.innerHeight,
        detectFinePointer()
      );
      setProfile((prev) => {
        if (
          prev.tier === next.tier &&
          prev.widthBucket === next.widthBucket &&
          prev.heightBucket === next.heightBucket &&
          prev.isPortrait === next.isPortrait &&
          prev.isTallPortrait === next.isTallPortrait &&
          prev.isShortViewport === next.isShortViewport &&
          prev.isShortLandscape === next.isShortLandscape &&
          prev.hasFinePointer === next.hasFinePointer &&
          prev.isMobileViewport === next.isMobileViewport
        ) {
          return prev;
        }
        return next;
      });
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(update);
    };

    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('orientationchange', scheduleUpdate, {
      passive: true,
    });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
    };
  }, []);

  return profile;
}

/**
 * Determines when the Queue Panel should collapse into a compact floating
 * launcher + glass overlay drawer instead of rendering inline side-by-side
 * with the centerpiece. Never forces overlay on standard 1920x1080 or 2560x1440.
 */
export function shouldOverlayQueue(
  preset: LayoutPresetId,
  profile: ResponsiveViewportProfile
): boolean {
  if (profile.isMobileViewport) return false;
  if (profile.width < 1200) return true;
  const isThreeColumnPreset =
    preset === 'floating-studio' || preset === 'music-hub';
  if (isThreeColumnPreset && profile.width < 1260) return true;
  return false;
}

export interface ResponsivePanelPlacement {
  hidden?: boolean;
  leftPct?: number;
  topCss?: string;
  bottomCss?: string;
  widthCss?: string;
  heightCss?: string;
  maxHeightCss?: string;
  useBottomAnchor?: boolean;
}

/**
 * Computes pure ephemeral visual placement overrides for non-standard viewports
 * (narrow snapped desktop windows, portrait desktop monitors, compact laptops,
 * and tablets) without touching saved desktop or mobile user geometries.
 *
 * Returns null on standard wide landscape desktop (>= 1440px, 761px..1250px+ height)
 * so 1920x1080 and 2560x1440 look 100% identical to the original design.
 */
export function computeResponsivePanelPlacement(params: {
  moduleId: LayoutModuleId;
  preset: LayoutPresetId;
  geom: PanelGeometry;
  hasCustomGeom: boolean;
  isEditingLayout: boolean;
  profile: ResponsiveViewportProfile;
  controlsHeightPx?: number;
}): ResponsivePanelPlacement | null {
  const {
    moduleId,
    preset,
    geom,
    hasCustomGeom,
    isEditingLayout,
    profile,
    controlsHeightPx = 54,
  } = params;

  if (isEditingLayout || profile.isMobileViewport) {
    return null;
  }

  // Standard wide landscape desktop (e.g. 1920x1080, 2560x1440): preserve identically
  if (
    profile.tier === 'wide' &&
    !profile.isPortrait &&
    !profile.isShortViewport &&
    profile.height <= 1300
  ) {
    return null;
  }

  // Wide landscape but ultra-tall or ultra-large (>1300px height landscape, e.g. 4K)
  if (
    profile.tier === 'wide' &&
    !profile.isPortrait &&
    !profile.isShortViewport
  ) {
    return null;
  }

  const overlayQueueActive = shouldOverlayQueue(preset, profile);
  const wPct = geom.wPct ?? 24;
  const hPct = geom.hPct ?? 24;

  // Respect user-customized desktop layouts at medium+ landscape sizes;
  // still apply clean bottom dock/overlay protection on narrow/portrait windows.
  if (hasCustomGeom && profile.width >= 1200 && !profile.isPortrait) {
    return null;
  }

  // 1. Wide Tall Portrait Monitor (e.g. 1440x2560)
  if (profile.tier === 'wide' && profile.isTallPortrait) {
    const controlsBottom = 20;
    const progressBottom = controlsBottom + Math.max(54, controlsHeightPx) + 18;

    if (moduleId === 'controls') {
      return {
        topCss: 'auto',
        bottomCss: `${controlsBottom}px`,
        useBottomAnchor: true,
      };
    }
    if (moduleId === 'progress') {
      return {
        topCss: 'auto',
        bottomCss: `${progressBottom}px`,
        heightCss: '22px',
        useBottomAnchor: true,
      };
    }
    if (moduleId === 'clock') {
      return {
        topCss: 'min(16.5%, 220px)',
        heightCss: 'min(16%, 220px)',
      };
    }
    if (
      moduleId === 'queue' ||
      moduleId === 'lyrics' ||
      moduleId === 'searchPanel' ||
      moduleId === 'sourceSelector'
    ) {
      return {
        maxHeightCss: moduleId === 'searchPanel' ? 'min(58vh, 840px)' : 'min(52vh, 720px)',
      };
    }
    if (
      moduleId === 'carousel' ||
      moduleId === 'aetherStage' ||
      moduleId === 'nocturneStage' ||
      moduleId === 'orbit'
    ) {
      return {
        topCss: '46%',
        maxHeightCss: '620px',
      };
    }
    return null;
  }

  // 2. Short Landscape Laptop (e.g. 1280x720, 1366x768)
  if (profile.width >= 1100 && profile.isShortViewport && !profile.isPortrait) {
    const controlsBottom = 10;
    const progressBottom = controlsBottom + Math.max(50, controlsHeightPx) + 14;

    if (moduleId === 'controls') {
      return {
        topCss: 'auto',
        bottomCss: `${controlsBottom}px`,
        widthCss: `min(94vw, max(${wPct}%, 580px))`,
        useBottomAnchor: true,
      };
    }
    if (moduleId === 'progress') {
      return {
        topCss: 'auto',
        bottomCss: `${progressBottom}px`,
        heightCss: '20px',
        widthCss: `min(88vw, max(${wPct}%, 420px))`,
        useBottomAnchor: true,
      };
    }
    if (moduleId === 'clock') {
      const isCornerClock = geom.xPct < 35 || geom.xPct > 65;
      return {
        topCss:
          preset === 'floating-studio'
            ? 'max(14.5%, 106px)'
            : isCornerClock
              ? 'max(17%, 118px)'
              : 'max(16.5%, 116px)',
        heightCss:
          preset === 'floating-studio'
            ? 'min(14%, 100px)'
            : 'min(15%, 104px)',
      };
    }
    if (moduleId === 'queue') {
      if (overlayQueueActive) {
        return { hidden: true };
      }
      return {
        topCss:
          preset === 'floating-studio'
            ? '59.5%'
            : preset === 'music-hub'
              ? '45.5%'
              : '48.5%',
        widthCss:
          preset === 'floating-studio'
            ? 'clamp(256px, 22.5vw, 320px)'
            : preset === 'music-hub'
              ? 'clamp(236px, 20vw, 290px)'
              : 'clamp(268px, 21.5vw, 330px)',
        heightCss:
          preset === 'floating-studio'
            ? '37%'
            : preset === 'music-hub'
              ? '62%'
              : '50%',
      };
    }
    if (moduleId === 'carousel') {
      return {
        topCss: preset === 'floating-studio' ? '48%' : '52%',
        widthCss:
          preset === 'floating-studio'
            ? 'min(44vw, 580px)'
            : 'min(50vw, 650px)',
        heightCss: preset === 'floating-studio' ? '42%' : '42%',
      };
    }
    if (
      moduleId === 'aetherStage' ||
      moduleId === 'nocturneStage' ||
      moduleId === 'orbit'
    ) {
      return {
        topCss: '50.5%',
        widthCss: 'min(52vw, 660px)',
        heightCss: '48%',
      };
    }
    if (moduleId === 'lyrics') {
      return {
        topCss: '47.5%',
        widthCss: 'clamp(258px, 22.5vw, 325px)',
        heightCss: '60%',
      };
    }
    if (moduleId === 'nowPlaying' && preset === 'floating-studio') {
      return {
        topCss: 'max(31%, 222px)',
        widthCss: 'clamp(256px, 22.5vw, 320px)',
        heightCss: 'min(15%, 108px)',
      };
    }
    if (moduleId === 'sourceSelector' && preset === 'music-hub') {
      return {
        topCss: '30%',
        widthCss: 'clamp(236px, 20vw, 290px)',
        heightCss: '33%',
      };
    }
    if (moduleId === 'nowPlaying' && preset === 'music-hub') {
      return {
        topCss: '63%',
        widthCss: 'clamp(236px, 20vw, 290px)',
        heightCss: '27%',
      };
    }
    if (moduleId === 'searchPanel' && preset === 'music-hub') {
      if (overlayQueueActive) {
        return {
          leftPct: 60.5,
          topCss: '45.5%',
          widthCss: 'min(71vw, 880px)',
          heightCss: '62%',
        };
      }
      return {
        topCss: '45.5%',
        widthCss: 'min(49vw, 660px)',
        heightCss: '62%',
      };
    }
    return null;
  }

  // 3. Medium Landscape (1100–1439px, standard height > 760px)
  if (profile.width >= 1100 && !profile.isPortrait) {
    if (moduleId === 'queue') {
      if (overlayQueueActive) {
        return { hidden: true };
      }
      return {
        widthCss: `clamp(248px, ${wPct}%, 340px)`,
      };
    }
    if (preset === 'music-hub') {
      if (moduleId === 'sourceSelector' || moduleId === 'nowPlaying') {
        return {
          widthCss: `clamp(236px, ${wPct}%, 296px)`,
        };
      }
      if (moduleId === 'searchPanel' && overlayQueueActive) {
        return {
          leftPct: 60.5,
          widthCss: 'min(71vw, 880px)',
        };
      }
    }
    if (
      moduleId === 'carousel' ||
      moduleId === 'aetherStage' ||
      moduleId === 'nocturneStage' ||
      moduleId === 'orbit'
    ) {
      return {
        widthCss:
          preset === 'floating-studio'
            ? 'min(45vw, 640px)'
            : 'min(52vw, 700px)',
      };
    }
    return null;
  }

  // 4. Compact / Portrait / Narrow Desktop Windows (600px – 1199px)
  // Clean single-column / stacked stage without side-panel collisions.
  const controlsBottom = profile.isTallPortrait ? 18 : 12;
  const progressBottom = controlsBottom + Math.max(50, controlsHeightPx) + 14;

  if (moduleId === 'queue') {
    return { hidden: true };
  }

  if (moduleId === 'controls') {
    return {
      leftPct: 50,
      topCss: 'auto',
      bottomCss: `${controlsBottom}px`,
      widthCss:
        profile.width < 720
          ? 'min(94vw, 620px)'
          : `min(92vw, max(${wPct}%, 620px))`,
      useBottomAnchor: true,
    };
  }

  if (moduleId === 'progress') {
    return {
      leftPct: 50,
      topCss: 'auto',
      bottomCss: `${progressBottom}px`,
      widthCss:
        profile.width < 720
          ? 'min(90vw, 560px)'
          : `min(86vw, max(${wPct}%, 440px))`,
      heightCss: '20px',
      useBottomAnchor: true,
    };
  }

  if (moduleId === 'clock') {
    return {
      leftPct: 50,
      topCss: profile.isTallPortrait
        ? 'min(16%, 220px)'
        : profile.isShortViewport
          ? 'max(17%, 116px)'
          : 'max(18%, 162px)',
      widthCss:
        profile.width < 720
          ? 'min(62vw, 340px)'
          : 'min(76vw, 480px)',
      heightCss: `min(${Math.min(15, hPct)}%, 116px)`,
    };
  }

  if (preset === 'floating-studio') {
    if (moduleId === 'nowPlaying') {
      return { hidden: true };
    }
    if (moduleId === 'carousel') {
      return {
        leftPct: 50,
        topCss: profile.height < 640 ? '50%' : profile.isTallPortrait ? '39%' : '40%',
        widthCss: 'min(92vw, 720px)',
        heightCss: profile.height < 640 ? '42%' : '31%',
        maxHeightCss: '380px',
      };
    }
    if (moduleId === 'lyrics') {
      if (profile.height < 640) {
        return { hidden: true };
      }
      return {
        leftPct: 50,
        topCss: profile.isTallPortrait ? '67%' : '68.5%',
        widthCss: 'min(90vw, 720px)',
        heightCss: '22%',
        maxHeightCss: '310px',
      };
    }
  }

  if (preset === 'music-hub') {
    if (moduleId === 'sourceSelector') {
      return { hidden: true };
    }
    if (moduleId === 'nowPlaying') {
      if (profile.height < 720) {
        return { hidden: true };
      }
      return {
        leftPct: 50,
        topCss: profile.isTallPortrait ? '18%' : 'max(20%, 156px)',
        widthCss: 'min(92vw, 760px)',
        heightCss: '13%',
        maxHeightCss: '116px',
      };
    }
    if (moduleId === 'searchPanel') {
      return {
        leftPct: 50,
        topCss: profile.height < 720 ? '47%' : '53.5%',
        widthCss: 'min(92vw, 780px)',
        heightCss: profile.height < 720 ? '60%' : '50%',
        maxHeightCss: '620px',
      };
    }
  }

  if (
    moduleId === 'carousel' ||
    moduleId === 'aetherStage' ||
    moduleId === 'nocturneStage' ||
    moduleId === 'orbit'
  ) {
    return {
      leftPct: 50,
      topCss: profile.isTallPortrait ? '46%' : '51%',
      widthCss:
        moduleId === 'orbit' ? 'min(92vw, 580px)' : 'min(92vw, 740px)',
      heightCss: profile.isShortViewport ? '42%' : '44%',
      maxHeightCss: '540px',
    };
  }

  return null;
}
