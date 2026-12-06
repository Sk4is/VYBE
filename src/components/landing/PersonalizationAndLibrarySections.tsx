import {
  Clock,
  Compass,
  FolderOpen,
  Heart,
  LayoutGrid,
  MonitorSpeaker,
  Move,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useState } from 'react';
import {
  CLOCK_FONT_STYLES,
  LAYOUT_PRESETS,
  PLAYBACK_BAR_PRESETS,
} from '../../data/layoutPresets';
import {
  ClockFontStyle,
  ClockFormat,
  LayoutPresetId,
  PlaybackBarPresetId,
  VisibilityMode,
} from '../../types/music';
import { LANDING_DEMO_RELEASES } from './landingData';
import { ScrollReveal } from './ScrollReveal';

interface PersonalizationAndLibrarySectionsProps {
  isEs: boolean;
}

export function PersonalizationAndLibrarySections({
  isEs,
}: PersonalizationAndLibrarySectionsProps) {
  const [layoutPreset, setLayoutPreset] =
    useState<LayoutPresetId>('cinematic-minimal');
  const [barPreset, setBarPreset] =
    useState<PlaybackBarPresetId>('glass-console');
  const [clockStyle, setClockStyle] =
    useState<ClockFontStyle>('cinematic-thin');
  const [clockFormat, setClockFormat] = useState<ClockFormat>('24h');
  const [visibilityMode, setVisibilityMode] =
    useState<VisibilityMode>('auto-5s');

  const release = LANDING_DEMO_RELEASES[2]; // Vermilion Echo
  const secondRelease = LANDING_DEMO_RELEASES[0];

  const handleSelectLayout = (id: LayoutPresetId) => {
    setLayoutPreset(id);
    const meta = LAYOUT_PRESETS.find((p) => p.id === id);
    if (meta) {
      setBarPreset(meta.defaultBarPreset);
    }
    if (id === 'nocturne') setClockStyle('classic-elegant');
    else if (id === 'aether' || id === 'ultra-minimal')
      setClockStyle('cinematic-thin');
  };

  const activeLayoutMeta =
    LAYOUT_PRESETS.find((p) => p.id === layoutPreset) ?? LAYOUT_PRESETS[0];
  const activeBarMeta =
    PLAYBACK_BAR_PRESETS.find((b) => b.id === barPreset) ??
    PLAYBACK_BAR_PRESETS[4];
  const activeClockMeta =
    CLOCK_FONT_STYLES.find((c) => c.id === clockStyle) ?? CLOCK_FONT_STYLES[0];

  const clockDisplay = clockFormat === '24h' ? '21:48' : '9:48 PM';
  const clockClass =
    clockStyle === 'classic-elegant'
      ? 'font-clock-serif'
      : clockStyle === 'digital-minimal'
        ? 'font-clock-mono'
        : clockStyle === 'neon-glow'
          ? 'font-clock-neon'
          : 'font-clock';

  const barContainerClass =
    barPreset === 'transparent-float'
      ? 'bg-transparent border-transparent shadow-none'
      : barPreset === 'minimal-line'
        ? 'bg-black/35 border-t border-white/15 rounded-xl'
        : barPreset === 'cinematic-dock'
          ? 'bg-[#090B10]/90 border border-white/15 rounded-xl w-full'
          : barPreset === 'floating-pill'
            ? 'vybe-liquid-glass rounded-full max-w-[420px] mx-auto'
            : 'vybe-liquid-glass rounded-2xl max-w-[460px] mx-auto';

  return (
    <>
      {/* SECTION 5: ACTUAL PERSONALIZATION FEATURES */}
      <section
        id="personalization"
        className="max-w-7xl mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-10"
      >
        <ScrollReveal>
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium tracking-[0.16em] uppercase text-white/55">
              {isEs ? 'Personalización real' : 'Real Personalization'}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
              {isEs
                ? '7 diseños espaciales, 5 barras de reproducción y reloj configurable.'
                : '7 spatial layouts, 5 playback bars, and a customizable clock.'}
            </h2>
            <p className="text-sm sm:text-base text-[#A1A6B5] leading-relaxed">
              {isEs
                ? 'Cada ajuste existe exactamente igual dentro de VYBE: cambia de diseño, reposiciona paneles arrastrando o configura la ocultación automática.'
                : 'Every control shown here matches the real Settings panel: switch presets, drag or resize modules in Layout Editor, or set auto-hide timing.'}
            </p>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={50}>
          <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-6 items-start">
            {/* Interactive Architectural Stage Preview */}
            <div className="rounded-[28px] border border-white/[0.12] bg-[#0B0D12]/90 p-5 sm:p-6 space-y-5 shadow-[0_28px_80px_rgba(0,0,0,0.75)]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-white/70" />
                  <span className="font-semibold text-white">
                    {activeLayoutMeta.name}
                  </span>
                </div>
                <span className="text-white/50">
                  {activeBarMeta.name} · {activeClockMeta.name}
                </span>
              </div>

              {/* Miniature Live Architectural Canvas */}
              <div className="relative h-72 sm:h-80 rounded-2xl overflow-hidden border border-white/[0.1] bg-[#06070A] p-4 flex flex-col justify-between">
                <img
                  src={release.artwork}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-20 blur-3xl scale-110 pointer-events-none"
                />

                {/* Top Clock placement (changes by real layout preset!) */}
                <div
                  className={`relative z-10 flex items-center ${
                    layoutPreset === 'nocturne' ||
                    layoutPreset === 'orbit-player' ||
                    layoutPreset === 'floating-studio'
                      ? 'justify-start'
                      : 'justify-center'
                  }`}
                >
                  <span
                    className={`${clockClass} text-3xl sm:text-4xl tracking-wider tabular-nums transition-all ${
                      clockStyle === 'bold-modern'
                        ? 'font-bold text-white'
                        : clockStyle === 'crystal-glass'
                          ? 'font-light text-white/75'
                          : 'font-light text-white/90'
                    }`}
                    style={
                      clockStyle === 'neon-glow'
                        ? {
                            textShadow: `0 0 22px rgba(${release.palette.glow.join(', ')}, 0.85)`,
                          }
                        : undefined
                    }
                  >
                    {clockDisplay}
                  </span>
                </div>

                {/* Middle Stage Content representing the 7 real layouts */}
                <div className="relative z-10 flex-1 flex items-center justify-center gap-4 px-2">
                  {layoutPreset === 'orbit-player' ? (
                    <div className="relative flex items-center justify-center">
                      <div className="w-28 h-28 rounded-full p-1 border-2 border-white/25 shadow-2xl">
                        <img
                          src={release.artwork}
                          alt={release.album}
                          className="w-full h-full rounded-full object-cover"
                        />
                      </div>
                      <img
                        src={secondRelease.artwork}
                        alt=""
                        className="w-10 h-10 rounded-full object-cover border border-white/20 -ml-3 mt-16 opacity-70"
                      />
                    </div>
                  ) : layoutPreset === 'nocturne' ? (
                    <div className="relative w-full max-w-[300px] h-32 rounded-xl border border-white/20 p-3 flex items-center gap-3 bg-black/40">
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-20 h-20 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-white/45">
                          Nocturne Frame
                        </p>
                        <p className="font-display text-sm font-semibold text-white truncate">
                          {release.album}
                        </p>
                        <p className="text-xs text-white/60 truncate">
                          {release.artist}
                        </p>
                      </div>
                    </div>
                  ) : layoutPreset === 'music-hub' ? (
                    <div className="grid grid-cols-[100px_1fr] gap-3 w-full max-w-[340px]">
                      <div className="rounded-xl vybe-liquid-glass-card p-2.5 text-[10px] text-white/75 space-y-1.5">
                        <p className="font-semibold text-white">Sources</p>
                        <p>Spotify</p>
                        <p className="opacity-60">Local Files</p>
                      </div>
                      <div className="rounded-xl vybe-liquid-glass-card p-2.5 flex items-center gap-2.5">
                        <img
                          src={release.artwork}
                          alt={release.album}
                          className="w-12 h-12 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {release.title}
                          </p>
                          <p className="text-[10px] text-white/60 truncate">
                            {release.artist}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : layoutPreset === 'aether' ||
                    layoutPreset === 'ultra-minimal' ? (
                    <div className="flex flex-col items-center gap-2">
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-24 h-24 rounded-xl object-cover border border-white/20 shadow-2xl"
                      />
                      <p className="text-xs font-medium text-white/80">
                        {release.title} · {release.artist}
                      </p>
                    </div>
                  ) : (
                    /* cinematic-minimal & floating-studio */
                    <div className="flex items-center justify-center gap-3 w-full">
                      {layoutPreset === 'floating-studio' && (
                        <div className="hidden sm:block rounded-xl vybe-liquid-glass-card p-2 w-24 text-[10px] text-white/70">
                          <p className="font-semibold text-white mb-1">Queue</p>
                          <p className="truncate">{release.title}</p>
                        </div>
                      )}
                      <img
                        src={secondRelease.artwork}
                        alt=""
                        className="w-14 h-14 rounded-lg object-cover opacity-45 border border-white/10"
                      />
                      <img
                        src={release.artwork}
                        alt={release.album}
                        className="w-24 h-24 rounded-xl object-cover border border-white/25 shadow-2xl"
                      />
                      <img
                        src={LANDING_DEMO_RELEASES[3].artwork}
                        alt=""
                        className="w-14 h-14 rounded-lg object-cover opacity-45 border border-white/10"
                      />
                      {layoutPreset === 'floating-studio' && (
                        <div className="hidden sm:block rounded-xl vybe-liquid-glass-card p-2 w-28 text-[10px] text-white/75">
                          <p className="font-semibold text-white mb-1">Lyrics</p>
                          <p className="line-clamp-2 opacity-75">
                            {isEs
                              ? release.lyrics[1].es
                              : release.lyrics[1].en}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Adaptive Playback Bar Preset Preview */}
                <div
                  className={`relative z-10 w-full px-3.5 py-2 flex items-center justify-between gap-3 transition-all duration-300 ${barContainerClass}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={release.artwork}
                      alt={release.title}
                      className="w-6 h-6 rounded object-cover shrink-0"
                    />
                    <span className="text-[11px] font-medium text-white truncate">
                      {release.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-bold"
                      style={{
                        backgroundColor: release.musicTheme.accent,
                        color: release.musicTheme.accentContrast,
                      }}
                    >
                      ❚❚
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
                <span className="inline-flex items-center gap-1.5">
                  <Move className="w-3.5 h-3.5" />
                  {isEs
                    ? 'Editor de diseño libre: arrastra y redimensiona módulos por preset'
                    : 'Free-form Layout Editor: drag & resize modules per preset'}
                </span>
                <span className="tabular-nums text-white/45">
                  {isEs ? 'Visibilidad:' : 'Visibility:'} {visibilityMode}
                </span>
              </div>
            </div>

            {/* Real Controls Stack */}
            <div className="space-y-5">
              {/* 7 Real Layout Presets */}
              <div className="rounded-2xl border border-white/[0.1] bg-[#0B0D12]/90 p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <LayoutGrid className="w-3.5 h-3.5 text-white/70" />
                  <span>
                    {isEs
                      ? '7 diseños predefinidos reales'
                      : '7 Real Layout Presets'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {LAYOUT_PRESETS.map((preset) => {
                    const active = layoutPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectLayout(preset.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors min-h-[36px] ${
                          active
                            ? 'bg-white/[0.14] border-white/30 text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-white/65 hover:text-white'
                        }`}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-white/55 leading-relaxed">
                  {activeLayoutMeta.subtitle}
                </p>
              </div>

              {/* 5 Real Playback Bar Presets */}
              <div className="rounded-2xl border border-white/[0.1] bg-[#0B0D12]/90 p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-white/70" />
                  <span>
                    {isEs
                      ? '5 estilos de barra de reproducción'
                      : '5 Playback Bar Presets'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PLAYBACK_BAR_PRESETS.map((bar) => {
                    const active = barPreset === bar.id;
                    return (
                      <button
                        key={bar.id}
                        type="button"
                        onClick={() => setBarPreset(bar.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors min-h-[36px] ${
                          active
                            ? 'bg-white/[0.14] border-white/30 text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-white/65 hover:text-white'
                        }`}
                      >
                        {bar.name}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-white/55">{activeBarMeta.desc}</p>
              </div>

              {/* 6 Real Clock Font Styles + 12h/24h + Auto-hide */}
              <div className="rounded-2xl border border-white/[0.1] bg-[#0B0D12]/90 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
                    <Clock className="w-3.5 h-3.5 text-white/70" />
                    {isEs
                      ? '6 estilos de reloj y ocultación automática'
                      : '6 Clock Styles & Auto-Hide'}
                  </span>
                  <div className="inline-flex rounded-lg bg-black/50 border border-white/10 p-0.5 text-[11px]">
                    {(['12h', '24h'] as ClockFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setClockFormat(fmt)}
                        className={`px-2 py-0.5 rounded-md ${
                          clockFormat === fmt
                            ? 'bg-white/15 text-white font-medium'
                            : 'text-white/55'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {CLOCK_FONT_STYLES.map((cs) => {
                    const active = clockStyle === cs.id;
                    return (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => setClockStyle(cs.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                          active
                            ? 'bg-white/[0.14] border-white/30 text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-white/60 hover:text-white'
                        }`}
                      >
                        {cs.name}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {(
                    [
                      { id: 'always', label: isEs ? 'Siempre visible' : 'Always' },
                      { id: 'auto-3s', label: 'Auto 3s' },
                      { id: 'auto-5s', label: 'Auto 5s' },
                      {
                        id: 'manual-immersive',
                        label: isEs ? 'Inmersivo manual' : 'Manual Immersive',
                      },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setVisibilityMode(mode.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                        visibilityMode === mode.id
                          ? 'bg-white/12 border-white/25 text-white'
                          : 'bg-transparent border-white/[0.08] text-white/55 hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* Subtle Divider */}
      <div aria-hidden="true" className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
      </div>

      {/* SECTION 6: LIBRARY, PLAYLISTS & MUSIC DISCOVERY */}
      <section
        id="library"
        className="max-w-7xl mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-10"
      >
        <ScrollReveal>
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium tracking-[0.16em] uppercase text-white/55">
              {isEs
                ? 'Biblioteca y descubrimiento'
                : 'Library & Music Discovery'}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
              {isEs
                ? 'Todo tu catálogo de Spotify, playlists y archivos locales en un solo lugar.'
                : 'Your Spotify catalog, custom playlists, and local media together.'}
            </h2>
          </div>
        </ScrollReveal>

        {/* Asymmetric Obsidian Bento */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Card 1: For You & Discover */}
          <ScrollReveal delayMs={40} className="md:col-span-7">
            <div className="h-full rounded-[24px] border border-white/[0.1] bg-[#0B0D12]/90 p-6 flex flex-col justify-between gap-5">
              <div className="space-y-2">
                <Compass className="w-5 h-5 text-white/75" />
                <h3 className="font-display text-xl font-semibold text-white">
                  {isEs
                    ? 'Para ti, Explorar y Búsqueda completa'
                    : 'For You, Discover & Full Search'}
                </h3>
                <p className="text-sm text-[#A1A6B5] leading-relaxed">
                  {isEs
                    ? 'Explora lo escuchado recientemente, tus artistas y temas principales, nuevos lanzamientos, estanterías temáticas y páginas completas de artista con buscador interno por discografía.'
                    : 'Browse recently played tracks, top artists and songs, new releases, curated discovery shelves, and full artist discography pages with instant track search.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-white/70">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                  <Search className="w-3.5 h-3.5" />
                  {isEs
                    ? 'Canciones, álbumes, artistas y playlists'
                    : 'Songs, albums, artists & playlists'}
                </span>
              </div>
            </div>
          </ScrollReveal>

          {/* Card 2: Playlists & Favorites */}
          <ScrollReveal delayMs={80} className="md:col-span-5">
            <div className="h-full rounded-[24px] border border-white/[0.1] bg-[#0B0D12]/90 p-6 flex flex-col justify-between gap-5">
              <div className="space-y-2">
                <Heart className="w-5 h-5 text-white/75" />
                <h3 className="font-display text-xl font-semibold text-white">
                  {isEs
                    ? 'Playlists personalizadas y Favoritos'
                    : 'Custom Playlists & Favorites'}
                </h3>
                <p className="text-sm text-[#A1A6B5] leading-relaxed">
                  {isEs
                    ? 'Crea listas con carátula propia, ordena por recientes o más escuchadas, guarda álbumes y consulta tu historial.'
                    : 'Create playlists with custom cover images, sort by recently played or most played, save albums, and revisit playback history.'}
                </p>
              </div>
            </div>
          </ScrollReveal>

          {/* Card 3: Local Audio & Video */}
          <ScrollReveal delayMs={120} className="md:col-span-5">
            <div className="h-full rounded-[24px] border border-white/[0.1] bg-[#0B0D12]/90 p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <FolderOpen className="w-5 h-5 text-white/75" />
                <h3 className="font-display text-lg font-semibold text-white">
                  {isEs
                    ? 'Archivos locales de audio y vídeo'
                    : 'Local Audio & Video Files'}
                </h3>
                <p className="text-sm text-[#A1A6B5] leading-relaxed">
                  {isEs
                    ? 'Carga pistas y vídeos locales directamente en tu escenario visual con soporte completo de letras.'
                    : 'Load local audio tracks or video files straight into the visual stage with full lyrics support.'}
                </p>
              </div>
            </div>
          </ScrollReveal>

          {/* Card 4: Spotify Connect + Isolated Account Security */}
          <ScrollReveal delayMs={160} className="md:col-span-7">
            <div className="h-full rounded-[24px] border border-white/[0.1] bg-[#0B0D12]/90 p-6 flex flex-col justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <MonitorSpeaker className="w-5 h-5 text-white/75" />
                  <h3 className="font-display text-lg font-semibold text-white">
                    Spotify Connect
                  </h3>
                  <p className="text-sm text-[#A1A6B5] leading-relaxed">
                    {isEs
                      ? 'Conecta Spotify con un clic (sin claves de desarrollador) y transfiere el audio entre tu navegador y tus dispositivos.'
                      : 'Link Spotify with one click—no developer keys required—and hand off playback across browser and active devices.'}
                  </p>
                </div>

                <div className="space-y-2">
                  <ShieldCheck className="w-5 h-5 text-white/75" />
                  <h3 className="font-display text-lg font-semibold text-white">
                    {isEs ? 'Cuentas aisladas y privacidad' : 'Isolated Accounts & Export'}
                  </h3>
                  <p className="text-sm text-[#A1A6B5] leading-relaxed">
                    {isEs
                      ? 'Cada usuario conserva sus ajustes, listas, clave de recuperación personal y exportación completa en JSON.'
                      : 'Each account keeps its own encrypted session, Backup Recovery Key, JSON export, and full deletion control.'}
                  </p>
                </div>
              </div>

              <p className="text-xs text-white/50 pt-2 border-t border-white/[0.08]">
                {isEs
                  ? 'Requisito real de Spotify: el streaming completo en navegador y Spotify Connect requiere una suscripción activa de Spotify Premium.'
                  : 'Real Spotify requirement: full browser streaming and Spotify Connect playback require an active Spotify Premium subscription.'}
              </p>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </>
  );
}
