import { useCallback } from 'react';
import { useVybe } from '../context/VybeContext';
import {
  AppLanguage,
  ClockFontStyle,
  LayoutModuleId,
  LayoutPresetId,
  LyricStylePreset,
  PlaybackBarPresetId,
} from '../types/music';
import {
  getLocalizedBarPresetCopy,
  getLocalizedClockFontCopy,
  getLocalizedLyricStyleCopy,
  getLocalizedModuleLabel,
  getLocalizedPresetCopy,
  translate,
  TranslationKey,
} from './translations';

export function useTranslation() {
  const { settings } = useVybe();
  const language: AppLanguage = settings.language === 'es' ? 'es' : 'en';
  const locale = language === 'es' ? 'es-ES' : 'en-US';

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) =>
      translate(language, key, vars),
    [language]
  );

  const presetCopy = useCallback(
    (presetId: LayoutPresetId) => getLocalizedPresetCopy(language, presetId),
    [language]
  );

  const barPresetCopy = useCallback(
    (presetId: PlaybackBarPresetId) =>
      getLocalizedBarPresetCopy(language, presetId),
    [language]
  );

  const clockFontCopy = useCallback(
    (fontId: ClockFontStyle) => getLocalizedClockFontCopy(language, fontId),
    [language]
  );

  const lyricStyleCopy = useCallback(
    (styleId: LyricStylePreset) => getLocalizedLyricStyleCopy(language, styleId),
    [language]
  );

  const moduleLabel = useCallback(
    (moduleId: LayoutModuleId) => getLocalizedModuleLabel(language, moduleId),
    [language]
  );

  const formatPlayedAt = useCallback(
    (isoString?: string | null): string => {
      if (!isoString) return '';
      const date = new Date(isoString);
      if (Number.isNaN(date.getTime())) return '';
      const now = new Date();
      const diffMs = Math.max(0, now.getTime() - date.getTime());
      const diffMin = Math.floor(diffMs / 60_000);
      if (diffMin < 1) return translate(language, 'common.justNow');
      if (diffMin < 60) {
        return translate(language, 'common.minutesAgo', { n: diffMin });
      }
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24 && date.getDate() === now.getDate()) {
        return translate(language, 'common.hoursAgo', { n: diffHours });
      }
      const timeStr = date.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
      });
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (
        date.getDate() === yesterday.getDate() &&
        date.getMonth() === yesterday.getMonth() &&
        date.getFullYear() === yesterday.getFullYear()
      ) {
        return translate(language, 'common.yesterdayAt', { time: timeStr });
      }
      const dateStr = date.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
      });
      return `${dateStr} · ${timeStr}`;
    },
    [language, locale]
  );

  const formatNumber = useCallback(
    (num: number): string => new Intl.NumberFormat(locale).format(num),
    [locale]
  );

  return {
    language,
    locale,
    t,
    presetCopy,
    barPresetCopy,
    clockFontCopy,
    lyricStyleCopy,
    moduleLabel,
    formatPlayedAt,
    formatNumber,
  };
}
