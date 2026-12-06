import {
  ChevronDown,
  Disc3,
  Heart,
  Home,
  Library,
  Menu,
  Mic2,
  MicOff,
  MoreHorizontal,
  Pause,
  Play,
  Repeat,
  Search,
  Settings,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { LANDING_DEMO_RELEASES } from './landingData';
import { ScrollReveal } from './ScrollReveal';

interface MobileExperienceShowcaseProps {
  isEs: boolean;
}

type MobileSurfaceTab = 'player' | 'share' | 'drawer';
type SharePreviewTemplate = 'vybe' | 'canvas' | 'minimal' | 'editorial';

export function MobileExperienceShowcase({
  isEs,
}: MobileExperienceShowcaseProps) {
  const [releaseIdx, setReleaseIdx] = useState(0); // Chrome Horizon first to prove zero forced purple!
  const [surfaceTab, setSurfaceTab] = useState<MobileSurfaceTab>('player');
  const [expanded, setExpanded] = useState(true);
  const [nowPlayingMode, setNowPlayingMode] = useState<'canvas' | 'lyrics-only'>(
    'canvas'
  );
  const [lyricsOverlayOn, setLyricsOverlayOn] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [liked, setLiked] = useState(true);
  const [shareTemplate, setShareTemplate] =
    useState<SharePreviewTemplate>('vybe');

  const release = LANDING_DEMO_RELEASES[releaseIdx];
  const paletteGlow = release.palette.glow.join(', ');
  const paletteDeep = (release.palette.deep ?? [10, 12, 18]).join(', ');
  const paletteSec = release.palette.secondary.join(', ');

  return (
    <section
      id="mobile"
      className="max-w-7xl mx-auto px-4 sm:px-8 py-16 sm:py-24"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-10 lg:gap-12 items-center">
        {/* Left Narrative + Real Mobile Capabilities */}
        <ScrollReveal>
          <div className="space-y-6">
            <div className="space-y-3 max-w-xl">
              <p className="text-xs font-medium tracking-[0.16em] uppercase text-white/55">
                {isEs ? 'Experiencia móvil' : 'Mobile Experience'}
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
                {isEs
                  ? 'Liquid Glass y color adaptativo real en tu teléfono.'
                  : 'True Liquid Glass and album-adaptive color on mobile.'}
              </h2>
              <p className="text-sm sm:text-base text-[#A1A6B5] leading-relaxed">
                {isEs
                  ? 'Sin colores morados fijos sobre tus canciones. VYBE extrae la paleta de cada portada para adaptar controles, barra de progreso, menú flotante y tarjetas compartibles.'
                  : 'Zero forced purple over your music. VYBE derives its mobile palette directly from each cover to tint transport controls, progress bars, navigation, and share cards.'}
              </p>
            </div>

            {/* Interactive Surface Switcher */}
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-white/60">
                {isEs ? 'Explorar pantallas móviles reales:' : 'Inspect real mobile surfaces:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    {
                      id: 'player' as MobileSurfaceTab,
                      label: isEs
                        ? 'Mini-reproductor y Ahora sonando'
                        : 'Mini-Player & Now Playing',
                    },
                    {
                      id: 'share' as MobileSurfaceTab,
                      label: isEs
                        ? 'Tarjetas compartibles (PNG)'
                        : 'Collectible Share Cards',
                    },
                    {
                      id: 'drawer' as MobileSurfaceTab,
                      label: isEs
                        ? 'Menú Liquid Glass'
                        : 'Liquid Glass Drawer',
                    },
                  ] as const
                ).map((tab) => {
                  const active = surfaceTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSurfaceTab(tab.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-all min-h-[40px] ${
                        active
                          ? 'bg-white/[0.14] border-white/30 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-white/65 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Adaptive Cover Palette Tester */}
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-white/60">
                {isEs
                  ? 'Prueba el sistema de color adaptativo con distintas carátulas:'
                  : 'Test the adaptive color system across covers:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {LANDING_DEMO_RELEASES.map((item, idx) => {
                  const active = idx === releaseIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setReleaseIdx(idx)}
                      className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs transition-all ${
                        active
                          ? 'bg-white/[0.12] border-white/30 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-white/65 hover:text-white'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                        style={{ backgroundColor: item.musicTheme.accent }}
                      />
                      <span>{item.album}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Verified Mobile Feature Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 space-y-1">
                <p className="text-sm font-semibold text-white">
                  {isEs ? 'Mini-player flotante' : 'Floating Mini-Player'}
                </p>
                <p className="text-xs text-white/60 leading-relaxed">
                  {isEs
                    ? 'Desliza hacia arriba o pulsa para expandir Canvas, letras sincronizadas e información del artista.'
                    : 'Tap or swipe up to expand Canvas, centered synced lyrics, and scrollable artist details.'}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 space-y-1">
                <p className="text-sm font-semibold text-white">
                  {isEs ? 'Exportación 9:16 real' : 'Real 9:16 Card Export'}
                </p>
                <p className="text-xs text-white/60 leading-relaxed">
                  {isEs
                    ? 'Genera tarjetas coleccionables en PNG con VYBE Signature, Tarjeta Canvas y colores de la carátula.'
                    : 'Export high-resolution PNG cards including VYBE Signature and Canvas Card using artwork-derived colors.'}
                </p>
              </div>
            </div>
          </div>
        </ScrollReveal>

        {/* Right Interactive Phone Preview */}
        <ScrollReveal delayMs={80}>
          <div className="relative mx-auto w-full max-w-[330px]">
            {/* Subtle Album-Tinted Halo */}
            <div
              aria-hidden="true"
              className="absolute -inset-6 rounded-[48px] blur-3xl opacity-45 pointer-events-none transition-all duration-700"
              style={{
                background: `radial-gradient(circle at 50% 48%, rgba(${paletteGlow}, 0.35), transparent 72%)`,
              }}
            />

            {/* Phone Shell */}
            <div
              className="relative rounded-[42px] border border-white/[0.16] bg-[#06070A] p-2.5 shadow-[0_32px_90px_rgba(0,0,0,0.9)]"
            >
              <div
                className="relative h-[610px] rounded-[34px] overflow-hidden border border-white/[0.08] flex flex-col justify-between transition-all duration-700"
                style={{
                  background: `linear-gradient(175deg, rgba(${paletteSec}, 0.45) 0%, rgba(${paletteDeep}, 0.96) 55%, #050609 100%)`,
                }}
              >
                {/* Blurred Artwork Layer */}
                <img
                  src={release.artwork}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-30 blur-2xl scale-110 pointer-events-none transition-all duration-700"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/30 to-black/85 pointer-events-none"
                />

                {/* SURFACE 1: PLAYER (Collapsed Mini-Player <-> Expanded MobileNowPlaying) */}
                {surfaceTab === 'player' && (
                  <>
                    {expanded ? (
                      <div className="relative z-10 h-full flex flex-col justify-between p-4">
                        {/* MobileNowPlaying Header */}
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setExpanded(false)}
                            aria-label={isEs ? 'Minimizar reproductor' : 'Collapse player'}
                            className="p-2 rounded-full bg-black/35 border border-white/15 text-white/85 hover:text-white transition-colors"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>

                          <div className="text-center min-w-0">
                            <p className="text-[9px] uppercase tracking-[0.18em] text-white/55">
                              {isEs ? 'Reproduciendo desde' : 'Playing from'}
                            </p>
                            <p className="text-[11px] font-semibold text-white truncate">
                              {release.album}
                            </p>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSurfaceTab('share')}
                              aria-label={isEs ? 'Compartir' : 'Share'}
                              className="p-2 rounded-full bg-black/35 border border-white/15 text-white/85 hover:text-white transition-colors"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSurfaceTab('drawer')}
                              aria-label={isEs ? 'Menú' : 'Menu'}
                              className="p-2 rounded-full bg-black/35 border border-white/15 text-white/85 hover:text-white transition-colors"
                            >
                              <MoreHorizontal className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Canvas vs Lyrics-Only Switcher + Quick Mic Toggle */}
                        <div className="flex items-center justify-center gap-2">
                          <div className="inline-flex rounded-full vybe-liquid-glass-pill p-0.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setNowPlayingMode('canvas')}
                              className="px-3 py-1 rounded-full font-medium transition-colors"
                              style={
                                nowPlayingMode === 'canvas'
                                  ? {
                                      backgroundColor: release.musicTheme.accent,
                                      color: release.musicTheme.accentContrast,
                                    }
                                  : { color: 'rgba(255,255,255,0.72)' }
                              }
                            >
                              Canvas
                            </button>
                            <button
                              type="button"
                              onClick={() => setNowPlayingMode('lyrics-only')}
                              className="px-3 py-1 rounded-full font-medium transition-colors"
                              style={
                                nowPlayingMode === 'lyrics-only'
                                  ? {
                                      backgroundColor: release.musicTheme.accent,
                                      color: release.musicTheme.accentContrast,
                                    }
                                  : { color: 'rgba(255,255,255,0.72)' }
                              }
                            >
                              {isEs ? 'Solo letras' : 'Lyrics Only'}
                            </button>
                          </div>

                          {nowPlayingMode === 'canvas' && (
                            <button
                              type="button"
                              onClick={() => setLyricsOverlayOn((v) => !v)}
                              aria-label={isEs ? 'Letras sobre Canvas' : 'Canvas lyrics toggle'}
                              className="p-1.5 rounded-full vybe-liquid-glass-pill text-white/85"
                              style={
                                lyricsOverlayOn
                                  ? {
                                      borderColor: release.musicTheme.border,
                                      color: release.musicTheme.accent,
                                    }
                                  : undefined
                              }
                            >
                              {lyricsOverlayOn ? (
                                <Mic2 className="w-3.5 h-3.5" />
                              ) : (
                                <MicOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>

                        {/* Center Artwork / Canvas + Synced Lyrics */}
                        <div className="flex-1 flex flex-col items-center justify-center py-2">
                          {nowPlayingMode === 'canvas' ? (
                            <div className="relative w-full h-56 rounded-2xl overflow-hidden border border-white/20 shadow-2xl flex items-center justify-center">
                              <img
                                src={release.artwork}
                                alt={release.album}
                                className="w-full h-full object-cover animate-vybe-ken-burns"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/20" />
                              {lyricsOverlayOn && (
                                <div className="relative z-10 px-4 text-center space-y-2">
                                  <p className="text-xs font-medium text-white/55">
                                    {isEs
                                      ? release.lyrics[0].es
                                      : release.lyrics[0].en}
                                  </p>
                                  <p className="font-display text-lg font-bold text-white leading-snug drop-shadow">
                                    {isEs
                                      ? release.lyrics[1].es
                                      : release.lyrics[1].en}
                                  </p>
                                  <p className="text-xs font-medium text-white/55">
                                    {isEs
                                      ? release.lyrics[2].es
                                      : release.lyrics[2].en}
                                  </p>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="w-full px-2 space-y-3 text-center">
                              {release.lyrics.map((line, i) => (
                                <p
                                  key={line.timeLabel}
                                  className={`font-display leading-snug ${
                                    i === 1
                                      ? 'text-lg font-bold text-white'
                                      : 'text-sm text-white/45'
                                  }`}
                                >
                                  {isEs ? line.es : line.en}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Track Metadata + Like + Adaptive Transport */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-display text-base font-bold text-white truncate">
                                {release.title}
                              </p>
                              <p
                                className="text-xs font-medium truncate"
                                style={{ color: release.musicTheme.textSecondary }}
                              >
                                {release.artist} · {release.album}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setLiked((l) => !l)}
                              aria-label={isEs ? 'Favorito' : 'Favorite'}
                              className="p-2 rounded-full transition-colors"
                              style={{
                                color: liked
                                  ? release.musicTheme.accent
                                  : 'rgba(255,255,255,0.55)',
                              }}
                            >
                              <Heart
                                className={`w-4 h-4 ${liked ? 'fill-current' : ''}`}
                              />
                            </button>
                          </div>

                          {/* Adaptive Progress Bar */}
                          <div className="space-y-1">
                            <div
                              className="h-1 w-full rounded-full overflow-hidden"
                              style={{
                                backgroundColor:
                                  release.musicTheme.progressInactive,
                              }}
                            >
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: '44%',
                                  backgroundColor:
                                    release.musicTheme.progressActive,
                                }}
                              />
                            </div>
                            <div className="flex justify-between text-[10px] font-mono tabular-nums text-white/50">
                              <span>01:28</span>
                              <span>{release.durationLabel}</span>
                            </div>
                          </div>

                          {/* Adaptive Controls */}
                          <div className="flex items-center justify-between px-2">
                            <Shuffle className="w-4 h-4 text-white/45" />
                            <button
                              type="button"
                              onClick={() =>
                                setReleaseIdx(
                                  (i) =>
                                    (i - 1 + LANDING_DEMO_RELEASES.length) %
                                    LANDING_DEMO_RELEASES.length
                                )
                              }
                              aria-label={isEs ? 'Anterior' : 'Previous'}
                              className="p-2 text-white/85"
                            >
                              <SkipBack className="w-5 h-5 fill-current" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsPlaying((p) => !p)}
                              aria-label={isEs ? 'Reproducir o pausar' : 'Play or pause'}
                              className="w-12 h-12 rounded-full flex items-center justify-center shadow-xl transition-all duration-500"
                              style={{
                                backgroundColor: release.musicTheme.accent,
                                color: release.musicTheme.accentContrast,
                              }}
                            >
                              {isPlaying ? (
                                <Pause className="w-5 h-5 fill-current" />
                              ) : (
                                <Play className="w-5 h-5 fill-current translate-x-[0.5px]" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReleaseIdx(
                                  (i) => (i + 1) % LANDING_DEMO_RELEASES.length
                                )
                              }
                              aria-label={isEs ? 'Siguiente' : 'Next'}
                              className="p-2 text-white/85"
                            >
                              <SkipForward className="w-5 h-5 fill-current" />
                            </button>
                            <Repeat className="w-4 h-4 text-white/45" />
                          </div>

                          {/* Scroll-cue About Artist Preview */}
                          <div className="rounded-xl vybe-liquid-glass-card px-3 py-2 flex items-center justify-between text-[10px] text-white/75">
                            <span className="truncate">
                              {isEs ? 'Sobre el artista:' : 'About artist:'}{' '}
                              <strong className="text-white">
                                {release.artist}
                              </strong>
                            </span>
                            <span
                              className="shrink-0 font-medium"
                              style={{ color: release.musicTheme.accent }}
                            >
                              {release.year}
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Collapsed Floating Liquid Glass Mini-Player */
                      <div className="relative z-10 h-full flex flex-col justify-between p-4">
                        <div className="flex items-center justify-between text-white/70">
                          <button
                            type="button"
                            onClick={() => setSurfaceTab('drawer')}
                            aria-label={isEs ? 'Abrir menú' : 'Open menu'}
                            className="p-2 rounded-full vybe-liquid-glass-pill"
                          >
                            <Menu className="w-4 h-4" />
                          </button>
                          <span className="text-[11px] font-medium text-white/60">
                            {isEs ? 'Escenario móvil' : 'Mobile Stage'}
                          </span>
                          <span className="w-8" />
                        </div>

                        <div className="text-center space-y-3 my-auto">
                          <div className="w-44 h-44 mx-auto rounded-2xl overflow-hidden border border-white/25 shadow-2xl">
                            <img
                              src={release.artwork}
                              alt={release.album}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <p className="text-xs text-white/60">
                            {isEs
                              ? 'Toca la barra inferior para expandir Ahora sonando'
                              : 'Tap the floating mini-player below to expand'}
                          </p>
                        </div>

                        <div className="vybe-liquid-glass rounded-2xl p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2.5">
                            <button
                              type="button"
                              onClick={() => setExpanded(true)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                            >
                              <img
                                src={release.artwork}
                                alt={release.title}
                                className="w-10 h-10 rounded-xl object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {release.title}
                                </p>
                                <p
                                  className="text-[11px] truncate"
                                  style={{ color: release.musicTheme.textSecondary }}
                                >
                                  {release.artist}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => setIsPlaying((p) => !p)}
                              aria-label={isEs ? 'Pausar o reproducir' : 'Play or pause'}
                              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors"
                              style={{
                                backgroundColor: release.musicTheme.accent,
                                color: release.musicTheme.accentContrast,
                              }}
                            >
                              {isPlaying ? (
                                <Pause className="w-4 h-4 fill-current" />
                              ) : (
                                <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
                              )}
                            </button>
                          </div>

                          <div
                            className="h-0.5 w-full rounded-full overflow-hidden"
                            style={{
                              backgroundColor:
                                release.musicTheme.progressInactive,
                            }}
                          >
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: '48%',
                                backgroundColor:
                                  release.musicTheme.progressActive,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* SURFACE 2: MOBILE SHARE CARD STUDIO */}
                {surfaceTab === 'share' && (
                  <div className="relative z-10 h-full flex flex-col justify-between p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        {isEs ? 'Compartir canción' : 'Share Song Card'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSurfaceTab('player')}
                        className="p-1.5 rounded-full bg-white/10 text-white/80 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Template Switcher */}
                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                      {(
                        [
                          { id: 'vybe', label: 'VYBE Signature' },
                          { id: 'canvas', label: 'Tarjeta Canvas' },
                          { id: 'editorial', label: 'Editorial' },
                          { id: 'minimal', label: 'Minimal' },
                        ] as const
                      ).map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setShareTemplate(tpl.id)}
                          className="px-2.5 py-1 rounded-full text-[10px] font-medium border transition-colors"
                          style={
                            shareTemplate === tpl.id
                              ? {
                                  backgroundColor: release.musicTheme.accent,
                                  color: release.musicTheme.accentContrast,
                                  borderColor: 'transparent',
                                }
                              : {
                                  backgroundColor: 'rgba(255,255,255,0.06)',
                                  color: 'rgba(255,255,255,0.75)',
                                  borderColor: 'rgba(255,255,255,0.12)',
                                }
                          }
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>

                    {/* Collectible Share Card Preview */}
                    <div
                      className="mx-auto w-56 rounded-2xl overflow-hidden border border-white/25 p-4 flex flex-col justify-between h-80 shadow-2xl relative transition-all duration-500"
                      style={{
                        background:
                          shareTemplate === 'minimal'
                            ? '#0B0D12'
                            : `linear-gradient(155deg, rgba(${paletteSec}, 0.92) 0%, rgba(${paletteDeep}, 0.98) 100%)`,
                      }}
                    >
                      {shareTemplate === 'canvas' && (
                        <img
                          src={release.artwork}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover opacity-55"
                        />
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/40 pointer-events-none"
                      />
                      <div className="relative z-10 flex items-center justify-between text-[10px] text-white/80">
                        <span className="font-display font-semibold tracking-wider">
                          VYBE
                        </span>
                        <span className="opacity-70">{release.year}</span>
                      </div>

                      <div className="relative z-10 my-auto flex flex-col items-center text-center gap-3">
                        <img
                          src={release.artwork}
                          alt={release.album}
                          className={`object-cover border border-white/25 shadow-xl ${
                            shareTemplate === 'canvas'
                              ? 'w-24 h-24 rounded-xl'
                              : 'w-32 h-32 rounded-2xl'
                          }`}
                        />
                        {shareTemplate === 'editorial' && (
                          <p className="text-[11px] italic text-white/85 line-clamp-2 px-1">
                            “{isEs ? release.lyrics[1].es : release.lyrics[1].en}”
                          </p>
                        )}
                      </div>

                      <div className="relative z-10 space-y-0.5 text-center">
                        <p className="font-display text-sm font-bold text-white truncate">
                          {release.title}
                        </p>
                        <p
                          className="text-[11px] font-medium truncate"
                          style={{ color: release.musicTheme.accent }}
                        >
                          {release.artist} · {release.album}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSurfaceTab('player')}
                      className="w-full py-2.5 rounded-xl text-xs font-semibold transition-colors"
                      style={{
                        backgroundColor: release.musicTheme.accent,
                        color: release.musicTheme.accentContrast,
                      }}
                    >
                      {isEs ? 'Volver al reproductor' : 'Back to Player'}
                    </button>
                  </div>
                )}

                {/* SURFACE 3: FLOATING LIQUID GLASS NAVIGATION DRAWER */}
                {surfaceTab === 'drawer' && (
                  <div className="relative z-10 h-full p-3 flex flex-col justify-between">
                    <div className="vybe-liquid-glass rounded-[26px] h-full p-4 flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="font-display text-sm font-semibold tracking-wide text-white">
                            VYBE
                          </span>
                          <button
                            type="button"
                            onClick={() => setSurfaceTab('player')}
                            className="p-1.5 rounded-full bg-white/[0.08] text-white/80 hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Compact Floating Profile Row */}
                        <div className="vybe-liquid-glass-card rounded-2xl p-2.5 flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-xs font-semibold text-white">
                            S
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">
                              Sofia
                            </p>
                            <p className="text-[10px] text-white/55 truncate">
                              Spotify Premium · Connected
                            </p>
                          </div>
                        </div>

                        {/* Minimal Translucent Navigation Rows */}
                        <nav className="space-y-1">
                          {[
                            {
                              icon: Disc3,
                              label: isEs ? 'Escenario' : 'Stage',
                              active: true,
                            },
                            {
                              icon: Home,
                              label: isEs ? 'Para ti' : 'For You',
                              active: false,
                            },
                            {
                              icon: Sparkles,
                              label: isEs ? 'Explorar' : 'Discover',
                              active: false,
                            },
                            {
                              icon: Search,
                              label: isEs ? 'Buscar' : 'Search',
                              active: false,
                            },
                            {
                              icon: Library,
                              label: isEs ? 'Biblioteca' : 'Library',
                              active: false,
                            },
                            {
                              icon: Settings,
                              label: isEs ? 'Ajustes' : 'Settings',
                              active: false,
                            },
                          ].map((row) => {
                            const Icon = row.icon;
                            return (
                              <div
                                key={row.label}
                                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs ${
                                  row.active
                                    ? 'bg-white/[0.12] border border-white/20 text-white font-medium'
                                    : 'text-white/70'
                                }`}
                              >
                                <span className="inline-flex items-center gap-2.5">
                                  <Icon className="w-4 h-4 opacity-80" />
                                  <span>{row.label}</span>
                                </span>
                                {row.active && (
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{
                                      backgroundColor: release.musicTheme.accent,
                                    }}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </nav>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSurfaceTab('player')}
                        className="w-full py-2 rounded-xl bg-white/[0.08] border border-white/15 text-[11px] font-medium text-white/85"
                      >
                        {isEs ? 'Volver al reproductor' : 'Return to Player'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
