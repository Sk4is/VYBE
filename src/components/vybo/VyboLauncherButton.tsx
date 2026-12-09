import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
import { computeMusicAdaptiveTheme } from '../../services/colorEngine';
import { VyboEyesPair } from './VyboCharacter';

interface VyboLauncherButtonProps {
  variant: 'desktop-nav' | 'mobile-header';
  isUltraMinimal?: boolean;
}

export function VyboLauncherButton({
  variant,
  isUltraMinimal = false,
}: VyboLauncherButtonProps) {
  const {
    vyboOpen,
    requestOpenVybo,
    registerVyboLauncherNode,
    settings,
    isUiHidden,
    activePalette,
  } = useVybe();
  const { t } = useTranslation();

  const [energized, setEnergized] = useState(false);
  const prevOpenRef = useRef(vyboOpen);

  useEffect(() => {
    if (prevOpenRef.current !== vyboOpen) {
      prevOpenRef.current = vyboOpen;
      setEnergized(true);
      const timer = window.setTimeout(() => setEnergized(false), 260);
      return () => window.clearTimeout(timer);
    }
  }, [vyboOpen]);

  const idleColorRgb = useMemo(
    () => computeMusicAdaptiveTheme(activePalette).accentTextRgb,
    [activePalette]
  );
  const eyeRgbCss = `${idleColorRgb[0]}, ${idleColorRgb[1]}, ${idleColorRgb[2]}`;

  const slot = variant === 'desktop-nav' ? 'desktop' : 'mobile';

  const handleRef = useCallback(
    (node: HTMLButtonElement | null) => {
      registerVyboLauncherNode(slot, node);
    },
    [registerVyboLauncherNode, slot]
  );

  const reducedMotion = Boolean(settings.reducedMotion);

  const handlePress = () => {
    setEnergized(true);
    requestOpenVybo();
  };

  if (variant === 'desktop-nav') {
    return (
      <button
        ref={handleRef}
        type="button"
        data-no-immersive="true"
        data-testid="vybo-launcher-btn"
        onClick={handlePress}
        aria-label={t('vybo.openAria')}
        title="VYBO"
        className={`relative group shrink-0 inline-flex items-center justify-center w-[44px] h-[28px] rounded-[11px] vybo-crt-screen transition-[transform,box-shadow,border-color,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.08] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 cursor-pointer ${
          isUltraMinimal ? 'opacity-85 hover:opacity-100' : 'opacity-100'
        } ${isUiHidden ? 'pointer-events-none' : 'pointer-events-auto'}`}
        style={
          {
            '--vybo-eye-rgb': eyeRgbCss,
            border: energized
              ? `1px solid rgba(${eyeRgbCss}, 0.72)`
              : `1px solid rgba(${eyeRgbCss}, 0.34)`,
            boxShadow: energized
              ? `0 6px 18px -4px rgba(0, 0, 0, 0.75), 0 0 22px -2px rgba(${eyeRgbCss}, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.28)`
              : `0 6px 16px -6px rgba(0, 0, 0, 0.72), 0 0 14px -4px rgba(${eyeRgbCss}, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.16)`,
          } as React.CSSProperties
        }
      >
        <div className="vybo-crt-scanlines z-10 rounded-[10px]" />
        <div className="vybo-crt-shimmer z-10 rounded-[10px]" />
        <div className="vybo-crt-vignette absolute inset-0 z-20 rounded-[10px]" />
        <div
          className="relative z-30 w-[26px] h-[13px]"
          style={{
            opacity: vyboOpen ? 0 : 1,
            transition: vyboOpen ? 'none' : 'opacity 140ms ease',
          }}
        >
          <VyboEyesPair
            expression="idle"
            idleColorRgb={idleColorRgb}
            reducedMotion={reducedMotion}
            compact
          />
        </div>
      </button>
    );
  }

  return (
    <button
      ref={handleRef}
      type="button"
      data-no-immersive="true"
      data-testid="vybo-launcher-mobile-btn"
      onClick={handlePress}
      aria-label={t('vybo.openAria')}
      title="VYBO"
      className={`min-[800px]:hidden min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
        isUiHidden ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      <span
        className="relative inline-flex items-center justify-center w-[40px] h-[28px] rounded-[11px] vybo-crt-screen transition-[box-shadow,border-color] duration-200"
        style={
          {
            '--vybo-eye-rgb': eyeRgbCss,
            border: energized
              ? `1px solid rgba(${eyeRgbCss}, 0.72)`
              : `1px solid rgba(${eyeRgbCss}, 0.34)`,
            boxShadow: energized
              ? `0 6px 18px -4px rgba(0, 0, 0, 0.75), 0 0 20px -2px rgba(${eyeRgbCss}, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.24)`
              : `0 6px 16px -6px rgba(0, 0, 0, 0.7), 0 0 12px -4px rgba(${eyeRgbCss}, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.14)`,
          } as React.CSSProperties
        }
      >
        <span className="vybo-crt-scanlines z-10 rounded-[10px]" />
        <span className="vybo-crt-shimmer z-10 rounded-[10px]" />
        <span className="vybo-crt-vignette absolute inset-0 z-20 rounded-[10px]" />
        <span
          className="relative z-30 w-[24px] h-[12px] block"
          style={{
            opacity: vyboOpen ? 0 : 1,
            transition: vyboOpen ? 'none' : 'opacity 140ms ease',
          }}
        >
          <VyboEyesPair
            expression="idle"
            idleColorRgb={idleColorRgb}
            reducedMotion={reducedMotion}
            compact
          />
        </span>
      </span>
    </button>
  );
}
