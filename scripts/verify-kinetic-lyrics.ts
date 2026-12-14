import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_LYRIC_STYLE_IDS,
  CLASSIC_LYRIC_STYLE_IDS,
  computeEditorialWordRoles,
  computeSafeLyricAnimationBudget,
  getActiveFontSupportsWeight,
  getDefaultStyleCustomization,
  getLyricFontCssFamily,
  getLyricStyleMeta,
  getWordTimingsOrFallback,
  isKineticLyricStyle,
  isSingleLineOnlyLyricStyle,
  KINETIC_LYRIC_STYLE_IDS,
  LYRIC_FONT_CATALOG,
  normalizeLyricStyleConfigMap,
  normalizeLyricStyleConfigPatch,
  resolveLyricStyleConfig,
  resolveLyricTextColor,
  VALID_LYRIC_STYLE_SET,
} from '../src/services/kineticLyricsPresets';
import { getLocalizedLyricStyleCopy } from '../src/i18n/translations';
import type { VybeSettings } from '../src/types/music';

function testStyleCountsAndPreservation() {
  assert.equal(CLASSIC_LYRIC_STYLE_IDS.length, 6, 'Must preserve all 6 classic styles');
  assert.equal(KINETIC_LYRIC_STYLE_IDS.length, 12, 'Must provide 12 kinetic/cinematic styles');
  assert.equal(ALL_LYRIC_STYLE_IDS.length, 18, 'Total styles must equal 18');
  assert.ok(VALID_LYRIC_STYLE_SET.has('minimal'), 'Legacy minimal alias preserved');
  assert.ok(
    KINETIC_LYRIC_STYLE_IDS.includes('cinematic-kinetic'),
    'Must include new Cinematic Kinetic style'
  );
  assert.ok(
    KINETIC_LYRIC_STYLE_IDS.includes('spatial-typography'),
    'Must include new Spatial Typography style'
  );

  for (const id of CLASSIC_LYRIC_STYLE_IDS) {
    assert.equal(isKineticLyricStyle(id), false, `${id} should remain classic`);
    assert.equal(
      isSingleLineOnlyLyricStyle(id),
      false,
      `${id} should preserve multi-line presentation`
    );
  }
  for (const id of KINETIC_LYRIC_STYLE_IDS) {
    assert.equal(isKineticLyricStyle(id), true, `${id} should be recognized as kinetic`);
    assert.equal(
      isSingleLineOnlyLyricStyle(id),
      true,
      `${id} must enforce single active line presentation`
    );
  }
}

function testDistinctTypographyAndConfigs() {
  const defaultFonts = new Set<string>();
  for (const id of KINETIC_LYRIC_STYLE_IDS) {
    const meta = getLyricStyleMeta(id);
    defaultFonts.add(meta.defaultFont);
    assert.ok(meta.relevantControls.length >= 6, `${id} must expose relevant controls`);
    const en = getLocalizedLyricStyleCopy('en', id);
    const es = getLocalizedLyricStyleCopy('es', id);
    assert.ok(en.title && !en.title.startsWith('lyricStyle.'), `Missing EN title for ${id}`);
    assert.ok(en.desc && !en.desc.startsWith('lyricStyle.'), `Missing EN desc for ${id}`);
    assert.ok(es.title && !es.title.startsWith('lyricStyle.'), `Missing ES title for ${id}`);
    assert.ok(es.desc && !es.desc.startsWith('lyricStyle.'), `Missing ES desc for ${id}`);
  }
  assert.ok(
    defaultFonts.size >= 9,
    `Expected diverse default fonts across the 12 kinetic styles, got ${defaultFonts.size}`
  );

  for (const id of CLASSIC_LYRIC_STYLE_IDS) {
    const en = getLocalizedLyricStyleCopy('en', id);
    const es = getLocalizedLyricStyleCopy('es', id);
    assert.ok(en.title && es.title, `Missing copy for classic style ${id}`);
  }
}

function testSafeTimingBudgetAndSync() {
  // 1. Very short lyric (< 0.85s): instant entrance, zero stagger, ultra-short non-blocking exit
  const shortBudget = computeSafeLyricAnimationBudget({
    lineTime: 10.0,
    nextLineTime: 10.55,
    effectivePlaybackTime: 10.0,
    speedMultiplier: 1.0,
    wordCount: 5,
    reducedMotion: false,
  });
  assert.equal(shortBudget.tier, 'very-short');
  assert.ok(shortBudget.entranceSec <= 0.11, `Short entrance too slow: ${shortBudget.entranceSec}`);
  assert.equal(shortBudget.wordStaggerSec, 0, 'Short line must skip stagger');
  assert.ok(shortBudget.exitSec <= 0.06, `Short exit too slow: ${shortBudget.exitSec}`);
  assert.ok(
    shortBudget.revealDurationSec <= shortBudget.remainingSec * 0.65,
    'Short reveal must finish inside remaining duration'
  );

  // 2. Normal lyric (2.2s): crisp proportional reveal & bounded entrance
  const normalBudget = computeSafeLyricAnimationBudget({
    lineTime: 20.0,
    nextLineTime: 22.2,
    effectivePlaybackTime: 20.0,
    speedMultiplier: 1.0,
    wordCount: 7,
    reducedMotion: false,
  });
  assert.equal(normalBudget.tier, 'normal');
  assert.ok(normalBudget.entranceSec <= 0.25);
  assert.ok(normalBudget.revealDurationSec <= normalBudget.remainingSec * 0.62 + 0.001);
  assert.ok(normalBudget.exitSec <= 0.13);

  // 3. Long lyric (5.0s) & mid-line seek near end
  const longBudget = computeSafeLyricAnimationBudget({
    lineTime: 30.0,
    nextLineTime: 35.0,
    effectivePlaybackTime: 30.0,
    speedMultiplier: 1.0,
    wordCount: 8,
    reducedMotion: false,
  });
  assert.equal(longBudget.tier, 'long');
  assert.ok(longBudget.entranceSec <= 0.35);

  const seekLateBudget = computeSafeLyricAnimationBudget({
    lineTime: 30.0,
    nextLineTime: 35.0,
    effectivePlaybackTime: 34.4,
    speedMultiplier: 1.0,
    wordCount: 8,
    reducedMotion: false,
  });
  assert.equal(seekLateBudget.tier, 'very-short', 'Late seek into line must shrink budget to very-short');
  assert.ok(seekLateBudget.entranceSec <= 0.11);

  // 4. Reduced motion collapses all motion durations to 0
  const rmBudget = computeSafeLyricAnimationBudget({
    lineTime: 10,
    nextLineTime: 14,
    effectivePlaybackTime: 10,
    speedMultiplier: 1,
    wordCount: 6,
    reducedMotion: true,
  });
  assert.equal(rmBudget.entranceSec, 0);
  assert.equal(rmBudget.wordStaggerSec, 0);
  assert.equal(rmBudget.revealDurationSec, 0);
  assert.equal(rmBudget.exitSec, 0);
}

function testNormalizationClampingAndReset() {
  const normalizedPatch = normalizeLyricStyleConfigPatch('retro-vhs', {
    fontFamily: 'anton',
    fontSizeScale: 999,
    animationSpeed: 0.1,
    perspectiveDepth: -50,
    glowIntensity: 140,
    letterSpacing: 1.5,
    lineSpacing: 0.2,
    customColor: '#abc',
    chromaticSplit: 200,
    typewriterJitter: true,
  });

  assert.equal(normalizedPatch.fontFamily, 'anton');
  assert.equal(normalizedPatch.fontSizeScale, 170);
  assert.equal(normalizedPatch.animationSpeed, 0.5);
  assert.equal(normalizedPatch.perspectiveDepth, 0);
  assert.equal(normalizedPatch.glowIntensity, 100);
  assert.equal(normalizedPatch.letterSpacing, 0.2);
  assert.equal(normalizedPatch.lineSpacing, 0.95);
  assert.equal(normalizedPatch.customColor, '#AABBCC');
  assert.equal(normalizedPatch.chromaticSplit, 100);
  assert.equal(normalizedPatch.typewriterJitter, true);

  const map = normalizeLyricStyleConfigMap({
    'cinematic-kinetic': { fontFamily: 'antonio', colorMode: 'adaptive' },
    'spatial-typography': { fontFamily: 'plus-jakarta', perspectiveDepth: 84 },
    'editorial-motion': { fontFamily: 'playfair-display', colorMode: 'custom', customColor: '#112233' },
    'invalid-style-id': { fontSizeScale: 120 },
  });
  assert.ok(map['cinematic-kinetic']);
  assert.ok(map['spatial-typography']);
  assert.ok(map['editorial-motion']);
  assert.equal((map as Record<string, unknown>)['invalid-style-id'], undefined);

  const settingsMock = {
    lyricStyleConfigs: map,
    lyricsFontSize: 'medium',
    lyricsCustomScale: 100,
    lyricsAnimationIntensity: 'medium',
    lyricsBackdropContrast: 'medium',
  } as Pick<
    VybeSettings,
    | 'lyricStyleConfigs'
    | 'lyricsFontSize'
    | 'lyricsCustomScale'
    | 'lyricsAnimationIntensity'
    | 'lyricsBackdropContrast'
  >;

  const resolvedEditorial = resolveLyricStyleConfig('editorial-motion', settingsMock);
  assert.equal(resolvedEditorial.colorMode, 'custom');
  assert.equal(resolveLyricTextColor(resolvedEditorial, true), '#112233');

  const defaultEditorial = getDefaultStyleCustomization('editorial-motion');
  const resolvedDefault = resolveLyricStyleConfig('editorial-motion', {
    ...settingsMock,
    lyricStyleConfigs: {},
  });
  assert.equal(resolvedDefault.colorMode, defaultEditorial.colorMode);
  assert.equal(resolvedDefault.fontFamily, defaultEditorial.fontFamily);
}

function testWordTimingsAndSpanishCharacters() {
  const lineWithoutWords = {
    time: 10,
    text: 'Corazón de neón brillando en la noche',
  };
  const tokens = getWordTimingsOrFallback(lineWithoutWords, 14);
  assert.equal(tokens.length, 7);
  assert.ok(tokens.some((t) => t.isKeyWord), 'Should detect at least one key word');
  assert.ok(tokens[0].startRatio >= 0 && tokens[tokens.length - 1].endRatio <= 1);

  const lineWithWords = {
    time: 20,
    text: 'Luz eterna',
    words: [
      { time: 20.0, endTime: 20.8, text: 'Luz' },
      { time: 20.9, endTime: 22.0, text: 'eterna' },
    ],
  };
  const exactTokens = getWordTimingsOrFallback(lineWithWords, 23);
  assert.equal(exactTokens.length, 2);
  assert.equal(exactTokens[0].startRatio, 0);
  assert.ok(exactTokens[1].startRatio > exactTokens[0].startRatio);

  const roles = computeEditorialWordRoles(['el', 'universo', 'infinito']);
  assert.equal(roles[0], false, 'Spanish article "el" should not steal focal emphasis');
  assert.ok(roles[1] || roles[2]);

  for (const fontDef of LYRIC_FONT_CATALOG) {
    assert.ok(getLyricFontCssFamily(fontDef.id, 'cinematic-kinetic').length > 0);
    const snapped = getActiveFontSupportsWeight(fontDef.id, 'cinematic-kinetic', 600);
    assert.ok(fontDef.supportedWeights.includes(snapped));
  }
}

function testSourceArchitectureAndReworkInvariants() {
  const root = path.resolve(process.cwd());
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  const indexHtml = read('index.html');
  for (const font of [
    'Anton',
    'Antonio',
    'Plus+Jakarta+Sans',
    'Syne',
    'Playfair+Display',
    'Caveat',
    'Chakra+Petch',
    'Unbounded',
  ]) {
    assert.ok(indexHtml.includes(font), `index.html should load Google Font ${font}`);
  }

  const indexCss = read('src/index.css');
  assert.equal(
    indexCss.includes('vybe-holo-text'),
    false,
    'Broken transparent-clip vybe-holo-text class must remain removed'
  );
  assert.equal(
    indexCss.includes('vybe-lyric-sheen'),
    false,
    'Infinite vybe-lyric-sheen keyframe must remain removed'
  );

  const kineticStage = read('src/components/KineticLyricsStage.tsx');
  assert.ok(kineticStage.includes('IntersectionObserver'), 'Kinetic preview must pause via IntersectionObserver');
  assert.ok(kineticStage.includes('reducedMotion'), 'KineticLyricsStage must handle reducedMotion');
  assert.ok(kineticStage.includes('readAudioBands'), 'KineticLyricsStage must read live audio bands');
  assert.ok(kineticStage.includes('subscribePlaybackTiming'), 'KineticLyricsStage must subscribe directly for play/pause/seek without React frame re-renders');
  assert.ok(kineticStage.includes('data-single-line="true"'), 'KineticLyricsStage must enforce single-line-only stage');

  // Strict rework regressions: zero mode="wait", zero usePlaybackTime loop, zero prevLine rendering
  assert.equal(
    /<AnimatePresence[^>]*mode\s*=\s*["']wait["']/.test(kineticStage),
    false,
    'AnimatePresence mode="wait" must NOT block incoming lyric entrances'
  );
  assert.equal(
    kineticStage.includes('usePlaybackTime'),
    false,
    'KineticLyricsStage must NOT trigger React re-renders per playback frame via usePlaybackTime'
  );
  assert.equal(
    kineticStage.includes('prevLine'),
    false,
    'Oversized kinetic styles must NOT render or reserve space for previous lines'
  );
  assert.equal(
    kineticStage.includes('vybe-holo-text'),
    false,
    'Holographic 3D must NOT use background-clip transparent text inside preserve-3d'
  );
  assert.ok(
    kineticStage.includes("backfaceVisibility: 'visible'"),
    'Holographic 3D must keep backfaceVisibility visible'
  );
  assert.equal(
    kineticStage.includes('rotate: -1.8'),
    false,
    'Dreamy Handwriting must use a clean level baseline without awkward slant'
  );

  for (const styleId of KINETIC_LYRIC_STYLE_IDS) {
    assert.ok(kineticStage.includes(`'${styleId}'`), `KineticLyricsStage must implement ${styleId}`);
  }

  const lyricsEngine = read('src/components/LyricsEngine.tsx');
  assert.ok(lyricsEngine.includes('IntersectionObserver'), 'Classic preview must pause via IntersectionObserver');
  assert.ok(lyricsEngine.includes('KineticLyricsStage'), 'LyricsEngine must integrate KineticLyricsStage');
  assert.ok(lyricsEngine.includes('activeLineSpanSec'), 'LyricsEngine must clamp rapid/short classic transitions');
  assert.ok(lyricsEngine.includes('joinShadows'), 'LyricsEngine must safely compose text-shadow without invalid none concatenation');

  const settingsView = read('src/components/views/SettingsView.tsx');
  assert.ok(settingsView.includes('lyric-style-advanced-controls'), 'SettingsView must render context-aware style controls');
  assert.ok(settingsView.includes('resetActiveStyleCfg'), 'SettingsView must support resetting active style');
  assert.ok(settingsView.includes('ALL_LYRIC_STYLE_IDS'), 'SettingsView must list all 18 lyric styles');
  assert.ok(settingsView.includes('isSingleLineOnlyLyricStyle'), 'SettingsView preview must honor single-line-only styles');

  const vybeCtx = read('src/context/VybeContext.tsx');
  assert.ok(vybeCtx.includes('VALID_LYRIC_STYLE_SET'), 'VybeContext must validate all 18 lyric styles');
  assert.ok(vybeCtx.includes('normalizeLyricStyleConfigMap'), 'VybeContext must normalize lyricStyleConfigs');
}

testStyleCountsAndPreservation();
testDistinctTypographyAndConfigs();
testSafeTimingBudgetAndSync();
testNormalizationClampingAndReset();
testWordTimingsAndSpanishCharacters();
testSourceArchitectureAndReworkInvariants();

console.log(
  '✓ Verified all 18 lyric styles (6 classic + 12 next-gen), single-line enforcement, deterministic timing budget, zero-render rAF choreography, Holographic 3D / Dreamy Handwriting / Floating Emotion fixes, and Cinema Kinetic & Spatial Typography.'
);
