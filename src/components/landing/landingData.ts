import albumChromeHorizon from '../../assets/images/album_chrome_horizon_1796294970730.jpg';
import albumEclipseViolet from '../../assets/images/album_eclipse_violet_1796294971623.jpg';
import albumMossNocturne from '../../assets/images/album_moss_nocturne_1796294969976.jpg';
import albumSolsticeAmber from '../../assets/images/album_solstice_amber_1796294968843.jpg';
import albumTidalIndigo from '../../assets/images/album_tidal_indigo_1796294969162.jpg';
import albumVermilionEcho from '../../assets/images/album_vermilion_echo_1796294969331.jpg';
import {
  computeMusicAdaptiveTheme,
  MusicAdaptiveThemeTokens,
} from '../../services/colorEngine';
import {
  CanvasLayout,
  LyricStylePreset,
  ThemePalette,
} from '../../types/music';

export interface LandingDemoLyricLine {
  timeSec: number;
  timeLabel: string;
  es: string;
  en: string;
}

export interface LandingDemoRelease {
  id: string;
  title: string;
  artist: string;
  album: string;
  releaseType: string;
  year: string;
  durationSec: number;
  durationLabel: string;
  genreEs: string;
  genreEn: string;
  artistBioEs: string;
  artistBioEn: string;
  artwork: string;
  palette: ThemePalette;
  musicTheme: MusicAdaptiveThemeTokens;
  lyrics: LandingDemoLyricLine[];
}

function buildRelease(
  base: Omit<LandingDemoRelease, 'musicTheme'>
): LandingDemoRelease {
  return {
    ...base,
    musicTheme: computeMusicAdaptiveTheme(base.palette),
  };
}

export const LANDING_DEMO_RELEASES: LandingDemoRelease[] = [
  buildRelease({
    id: 'chrome-horizon',
    title: 'Glass Corridor',
    artist: 'Klara Vance',
    album: 'Chrome Horizon',
    releaseType: 'Álbum',
    year: '2025',
    durationSec: 232,
    durationLabel: '03:52',
    genreEs: 'Electrónica ambiental',
    genreEn: 'Ambient Electronic',
    artistBioEs:
      'Producción arquitectónica centrada en sintetizadores analógicos, texturas metálicas y atmósferas nocturnas.',
    artistBioEn:
      'Architectural electronic producer focused on analog synths, brushed textures, and nocturnal soundstages.',
    artwork: albumChromeHorizon,
    palette: {
      primary: [142, 158, 178],
      secondary: [30, 36, 46],
      accent: [216, 224, 236],
      glow: [158, 176, 198],
      deep: [10, 12, 18],
    },
    lyrics: [
      {
        timeSec: 54,
        timeLabel: '00:54',
        es: 'Reflejos fríos cruzan el cristal del pasillo',
        en: 'Cold reflections drift across the corridor glass',
      },
      {
        timeSec: 68,
        timeLabel: '01:08',
        es: 'Cada acorde limpia el ruido de la ciudad',
        en: 'Every chord clears the city static away',
      },
      {
        timeSec: 84,
        timeLabel: '01:24',
        es: 'Solo queda luz blanca suspendida en silencio',
        en: 'Only pale silver light remains suspended in calm',
      },
      {
        timeSec: 101,
        timeLabel: '01:41',
        es: 'El pulso marca el ritmo sobre el acero',
        en: 'The pulse keeps steady over brushed steel',
      },
    ],
  }),
  buildRelease({
    id: 'solstice-amber',
    title: 'Afterglow Study',
    artist: 'Mateo Soler',
    album: 'Solstice Amber',
    releaseType: 'EP',
    year: '2025',
    durationSec: 208,
    durationLabel: '03:28',
    genreEs: 'Neo-Soul · Electrónica cálida',
    genreEn: 'Neo-Soul · Warm Electronic',
    artistBioEs:
      'Compositor e instrumentista que combina Rhodes saturado en cinta con percusiones suaves de medianoche.',
    artistBioEn:
      'Composer blending tape-warmed Rhodes keys with understated late-night percussion.',
    artwork: albumSolsticeAmber,
    palette: {
      primary: [214, 152, 74],
      secondary: [56, 36, 18],
      accent: [246, 196, 124],
      glow: [228, 162, 82],
      deep: [16, 11, 7],
    },
    lyrics: [
      {
        timeSec: 46,
        timeLabel: '00:46',
        es: 'Ámbar tardío entrando por la persiana',
        en: 'Late amber light slipping through the blinds',
      },
      {
        timeSec: 63,
        timeLabel: '01:03',
        es: 'Las notas caen despacio antes del anochecer',
        en: 'Notes fall slowly before night settles in',
      },
      {
        timeSec: 79,
        timeLabel: '01:19',
        es: 'Guarda el eco dorado entre cada compás',
        en: 'Hold the golden echo between every bar',
      },
      {
        timeSec: 94,
        timeLabel: '01:34',
        es: 'Todo el cuarto respira en calma',
        en: 'The whole room breathes in quiet warmth',
      },
    ],
  }),
  buildRelease({
    id: 'vermilion-echo',
    title: 'Red Static',
    artist: 'Noa Riven',
    album: 'Vermilion Echo',
    releaseType: 'Álbum',
    year: '2024',
    durationSec: 221,
    durationLabel: '03:41',
    genreEs: 'Indie Alt · Synthwave',
    genreEn: 'Alt Indie · Synthwave',
    artistBioEs:
      'Voz principal y diseño sonoro enfocado en bajos profundos y paisajes de neón cálido.',
    artistBioEn:
      'Vocalist and sound designer crafting sub-heavy rhythms and warm crimson horizons.',
    artwork: albumVermilionEcho,
    palette: {
      primary: [214, 88, 76],
      secondary: [58, 22, 22],
      accent: [244, 134, 118],
      glow: [226, 98, 84],
      deep: [18, 8, 9],
    },
    lyrics: [
      {
        timeSec: 51,
        timeLabel: '00:51',
        es: 'Chispas bermellón vibrando en el horizonte',
        en: 'Vermilion sparks humming along the horizon',
      },
      {
        timeSec: 69,
        timeLabel: '01:09',
        es: 'El bajo enciende el aire sin perder control',
        en: 'Sub-bass ignites the room without losing grace',
      },
      {
        timeSec: 86,
        timeLabel: '01:26',
        es: 'Cada verso responde al latido de la pista',
        en: 'Every verse answers the pulse of the track',
      },
      {
        timeSec: 102,
        timeLabel: '01:42',
        es: 'Seguimos la señal hasta el último compás',
        en: 'Following the signal to the final bar',
      },
    ],
  }),
  buildRelease({
    id: 'moss-nocturne',
    title: 'Cedar & Rain',
    artist: 'Sora Lind',
    album: 'Moss Nocturne',
    releaseType: 'Álbum',
    year: '2024',
    durationSec: 254,
    durationLabel: '04:14',
    genreEs: 'Orgánica · Downtempo',
    genreEn: 'Organic · Downtempo',
    artistBioEs:
      'Grabaciones de campo, cuerdas íntimas y sintetizadores modulares inspirados en bosques húmedos.',
    artistBioEn:
      'Field recordings, intimate strings, and modular textures inspired by rain-soaked cedar.',
    artwork: albumMossNocturne,
    palette: {
      primary: [94, 158, 122],
      secondary: [24, 46, 36],
      accent: [152, 214, 178],
      glow: [108, 176, 138],
      deep: [8, 16, 12],
    },
    lyrics: [
      {
        timeSec: 59,
        timeLabel: '00:59',
        es: 'Lluvia constante sobre hojas de cedro',
        en: 'Steady rain over cedar leaves',
      },
      {
        timeSec: 75,
        timeLabel: '01:15',
        es: 'Verdes profundos respiran al ritmo del pulso',
        en: 'Deep greens breathe alongside the beat',
      },
      {
        timeSec: 91,
        timeLabel: '01:31',
        es: 'El tiempo se abre entre capas suaves',
        en: 'Time unfolds between layered chords',
      },
      {
        timeSec: 109,
        timeLabel: '01:49',
        es: 'Calma orgánica bajo la noche cerrada',
        en: 'Organic calm beneath the quiet canopy',
      },
    ],
  }),
  buildRelease({
    id: 'tidal-indigo',
    title: 'Deep Current',
    artist: 'Elian Cruz',
    album: 'Tidal Indigo',
    releaseType: 'Single',
    year: '2025',
    durationSec: 215,
    durationLabel: '03:35',
    genreEs: 'Deep House · Atmosférico',
    genreEn: 'Deep House · Atmospheric',
    artistBioEs:
      'Texturas subacuáticas y bajos profundos concebidos para sesiones nocturnas sin interrupciones.',
    artistBioEn:
      'Sub-aquatic synth pads and rolling basslines built for uninterrupted late-night listening.',
    artwork: albumTidalIndigo,
    palette: {
      primary: [84, 154, 198],
      secondary: [20, 42, 62],
      accent: [148, 210, 242],
      glow: [96, 168, 214],
      deep: [7, 14, 22],
    },
    lyrics: [
      {
        timeSec: 44,
        timeLabel: '00:44',
        es: 'Corrientes lentas bajo una superficie azul',
        en: 'Slow currents beneath an indigo surface',
      },
      {
        timeSec: 61,
        timeLabel: '01:01',
        es: 'Cada ola cambia el matiz del escenario',
        en: 'Every wave shifts the hue across the stage',
      },
      {
        timeSec: 77,
        timeLabel: '01:17',
        es: 'Flotando entre luces de cobalto suave',
        en: 'Drifting through soft cobalt reflections',
      },
      {
        timeSec: 95,
        timeLabel: '01:35',
        es: 'Sin prisas hasta el amanecer',
        en: 'Unrushed until the first light breaks',
      },
    ],
  }),
  buildRelease({
    id: 'eclipse-violet',
    title: 'Lunar Orbit',
    artist: 'Vespera',
    album: 'Eclipse Violet',
    releaseType: 'Álbum',
    year: '2025',
    durationSec: 244,
    durationLabel: '04:04',
    genreEs: 'Dream Pop · Synth',
    genreEn: 'Dream Pop · Synth',
    artistBioEs:
      'Proyecto nocturno de sintetizadores envolventes y armonías vocales espaciales.',
    artistBioEn:
      'Nocturnal project weaving wide analog pads and spatial vocal harmonies.',
    artwork: albumEclipseViolet,
    palette: {
      primary: [134, 112, 228],
      secondary: [34, 24, 72],
      accent: [188, 174, 248],
      glow: [148, 126, 242],
      deep: [11, 9, 22],
    },
    lyrics: [
      {
        timeSec: 52,
        timeLabel: '00:52',
        es: 'Sombras nocturnas alineadas en órbita',
        en: 'Night shadows aligned in quiet orbit',
      },
      {
        timeSec: 70,
        timeLabel: '01:10',
        es: 'Luces violetas dibujan el contorno del ritmo',
        en: 'Violet reflections trace the contour of the beat',
      },
      {
        timeSec: 88,
        timeLabel: '01:28',
        es: 'Cada frase aparece en el instante exacto',
        en: 'Every line lands on the exact millisecond',
      },
      {
        timeSec: 105,
        timeLabel: '01:45',
        es: 'Un universo visual hecho para escuchar',
        en: 'A visual universe crafted for deep listening',
      },
    ],
  }),
];

export interface LandingLyricStyleMeta {
  id: LyricStylePreset;
  nameEs: string;
  nameEn: string;
  descEs: string;
  descEn: string;
}

export const LANDING_LYRIC_STYLES: LandingLyricStyleMeta[] = [
  {
    id: 'curved-carousel',
    nameEs: 'Cilindro 3D curvo',
    nameEn: 'Curved 3D Cylinder',
    descEs: 'Las líneas giran sobre una rueda espacial en profundidad.',
    descEn: 'Lines revolve along a curved spatial lyric drum.',
  },
  {
    id: 'cinematic-3d',
    nameEs: 'Zoom de profundidad',
    nameEn: 'Depth Zoom',
    descEs: 'La estrofa activa avanza hacia delante y enfoca el verso.',
    descEn: 'Active line zooms forward along the Z axis with focus.',
  },
  {
    id: 'floating-depth',
    nameEs: 'Tarjetas flotantes',
    nameEn: 'Floating Cards',
    descEs: 'Cápsulas translúcidas de cristal elevadas sobre el fondo.',
    descEn: 'Translucent glass capsules elevated over the backdrop.',
  },
  {
    id: 'cinematic-reveal',
    nameEs: 'Revelado cinematográfico',
    nameEn: 'Cinematic Reveal',
    descEs: 'Barrido tipográfico limpio línea por línea.',
    descEn: 'Crisp typographic sweep synchronized to each phrase.',
  },
  {
    id: 'smooth-flow',
    nameEs: 'Flujo continuo',
    nameEn: 'Continuous Flow',
    descEs: 'Desplazamiento fluido y minimalista sin distracciones.',
    descEn: 'Fluid vertical scroll with restrained visual contrast.',
  },
  {
    id: 'karaoke-glow',
    nameEs: 'Neón karaoke',
    nameEn: 'Karaoke Neon',
    descEs: 'Resalte luminoso palabra por palabra con el color del álbum.',
    descEn: 'Word-by-word highlight tinted by the album palette.',
  },
];

export interface LandingCanvasLayoutMeta {
  id: CanvasLayout;
  nameEs: string;
  nameEn: string;
  descEs: string;
  descEn: string;
}

export const LANDING_CANVAS_LAYOUTS: LandingCanvasLayoutMeta[] = [
  {
    id: 'original',
    nameEs: 'Original',
    nameEn: 'Original',
    descEs: 'Lienzo vertical centrado con aura ambiental de la carátula.',
    descEn: 'Centered vertical loop framed by ambient artwork blur.',
  },
  {
    id: 'lateral',
    nameEs: 'Lateral',
    nameEn: 'Lateral',
    descEs: 'Lienzo vertical a un lado y letras sincronizadas frente a él.',
    descEn: 'Vertical Canvas anchored on one side beside live lyrics.',
  },
  {
    id: 'diffuse',
    nameEs: 'Difuso',
    nameEn: 'Diffuse',
    descEs: 'Fusión suave de bordes para integrar vídeo y tipografía.',
    descEn: 'Feathered edges blending motion seamlessly into lyrics.',
  },
  {
    id: 'stage',
    nameEs: 'Escenario',
    nameEn: 'Stage',
    descEs: 'Encuadre panorámico cinematográfico con reloj superior.',
    descEn: 'Cinematic stage framing paired with the top clock.',
  },
  {
    id: 'fullscreen',
    nameEs: 'Pantalla completa',
    nameEn: 'Fullscreen',
    descEs: 'Lienzo a pantalla completa bajo las letras sincronizadas.',
    descEn: 'Edge-to-edge full-screen backdrop beneath synced lyrics.',
  },
];
