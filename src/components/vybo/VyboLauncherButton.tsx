import { useCallback } from 'react';
import { useVybe } from '../../context/VybeContext';
import { useTranslation } from '../../i18n/useTranslation';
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
  } = useVybe();
  const { t } = useTranslation();

  const slot = variant === 'desktop-nav' ? 'desktop' : 'mobile';

  const handleRef = useCallback(
    (node: HTMLButtonElement | null) => {
      registerVyboLauncherNode(slot, node);
    },
    [registerVyboLauncherNode, slot]
  );

  const reducedMotion = Boolean(settings.reducedMotion);

  if (variant === 'desktop-nav') {
    return (
      <button
        ref={handleRef}
        type="button"
        data-no-immersive="true"
        data-testid="vybo-launcher-btn"
        onClick={requestOpenVybo}
        aria-label={t('vybo.openAria')}
        title="VYBO"
        className={`relative group shrink-0 inline-flex items-center justify-center w-[44px] h-[28px] rounded-[11px] vybo-crt-screen transition-[transform,box-shadow,border-color,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.08] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 cursor-pointer ${
          isUltraMinimal ? 'opacity-85 hover:opacity-100' : 'opacity-100'
        } ${isUiHidden ? 'pointer-events-none' : 'pointer-events-auto'}`}
        style={{
          border: '1px solid rgba(var(--vybe-accent-text-rgb), 0.3)',
          boxShadow:
            '0 6px 16px -6px rgba(0, 0, 0, 0.72), 0 0 14px -4px rgba(var(--vybe-glow), 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
        }}
      >
        <div className="vybo-crt-scanlines z-10 rounded-[10px]" />
        <div className="vybo-crt-shimmer z-10 rounded-[10px]" />
        <div className="vybo-crt-vignette absolute inset-0 z-20 rounded-[10px]" />
        <div
          className={`relative z-30 w-[26px] h-[13px] transition-opacity duration-150 ${
            vyboOpen ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <VyboEyesPair
            expression="idle"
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
      onClick={requestOpenVybo}
      aria-label={t('vybo.openAria')}
      title="VYBO"
      className={`min-[800px]:hidden min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
        isUiHidden ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      <span
        className="relative inline-flex items-center justify-center w-[40px] h-[28px] rounded-[11px] vybo-crt-screen"
        style={{
          border: '1px solid rgba(var(--vybe-accent-text-rgb), 0.3)',
          boxShadow:
            '0 6px 16px -6px rgba(0, 0, 0, 0.7), 0 0 12px -4px rgba(var(--vybe-glow), 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
        }}
      >
        <span className="vybo-crt-scanlines z-10 rounded-[10px]" />
        <span className="vybo-crt-shimmer z-10 rounded-[10px]" />
        <span className="vybo-crt-vignette absolute inset-0 z-20 rounded-[10px]" />
        <span
          className={`relative z-30 w-[24px] h-[12px] block transition-opacity duration-150 ${
            vyboOpen ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <VyboEyesPair
            expression="idle"
            reducedMotion={reducedMotion}
            compact
          />
        </span>
      </span>
    </button>
  );
}
