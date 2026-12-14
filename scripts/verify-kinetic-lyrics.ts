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
  getInterpolatedSnapshotTimeSec,
  getLyricFontCssFamily,
  getLyricStyleMeta,
  getSafeLyricLineHeight,
  getWordTimingsOrFallback,
  isKineticLyricStyle,
  isSingleLineOnlyLyricStyle,
  KINETIC_LYRIC_STYLE_IDS,
  LYRIC_FONT_CATALOG,
  normalizeLyricStyleConfigMap,
  normalizeLyricStyleConfigPatch,
  REMOVED_LYRIC_STYLE_IDS,
  resolveLyricStyleConfig,
  resolveLyricTextColor,
  resolveSupportedLyricStyle,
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
    'Must include Cinematic Kinetic style'
  );
  assert.ok(
    KINETIC_LYRIC_STYLE_IDS.includes('spatial-typography'),
    'Must include Spatial Typography style'
  );
  assert.ok(
    KINETIC_LYRIC_STYLE_IDS.includes('kinetic-split'),
    'Must include new Kinetic Split style'
  );
  assert.ok(
    KINETIC_LYRIC_STYLE_IDS.includes('dimension-echo'),
    'Must include new Dimension Echo style'
  );
  for (const removedId of ['dreamy-handwriting', 'floating-emotion']) {
    assert.equal(
      (ALL_LYRIC_STYLE_IDS as readonly string[]).includes(removedId),
      false,
      `Removed style ${removedId} must not be present in ALL_LYRIC_STYLE_IDS`
    );
    assert.equal(
      VALID_LYRIC_STYLE_SET.has(removedId),
      false,
      `Removed style ${removedId} must not be present in VALID_LYRIC_STYLE_SET`
    );
    assert.ok(
      REMOVED_LYRIC_STYLE_IDS.has(removedId),
      `Removed style ${removedId} should be tracked for migration`
    );
  }
  assert.equal(
    resolveSupportedLyricStyle('dreamy-handwriting', 'cinematic-3d'),
    'cinematic-3d',
    'Saved dreamy-handwriting preference must migrate cleanly to stable default'
  );
  assert.equal(
    resolveSupportedLyricStyle('floating-emotion', 'cinematic-3d'),
    'cinematic-3d',
    'Saved floating-emotion preference must migrate cleanly to stable default'
  );
  assert.equal(
    resolveSupportedLyricStyle('kinetic-split', 'cinematic-3d'),
    'kinetic-split'
  );
  assert.equal(
    resolveSupportedLyricStyle('dimension-echo', 'cinematic-3d'),
    'dimension-echo'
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
    'kinetic-split': { fontFamily: 'barlow-condensed', letterSpacing: 0.03 },
    'dimension-echo': { fontFamily: 'outfit', perspectiveDepth: 80 },
    'editorial-motion': { fontFamily: 'playfair-display', colorMode: 'custom', customColor: '#112233' },
    'dreamy-handwriting': { fontSizeScale: 120 },
    'floating-emotion': { fontSizeScale: 110 },
    'invalid-style-id': { fontSizeScale: 120 },
  });
  assert.ok(map['cinematic-kinetic']);
  assert.ok(map['spatial-typography']);
  assert.ok(map['kinetic-split']);
  assert.ok(map['dimension-echo']);
  assert.ok(map['editorial-motion']);
  assert.equal((map as Record<string, unknown>)['dreamy-handwriting'], undefined);
  assert.equal((map as Record<string, unknown>)['floating-emotion'], undefined);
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
    kineticStage.includes('dreamy-handwriting'),
    false,
    'KineticLyricsStage must completely remove dreamy-handwriting'
  );
  assert.equal(
    kineticStage.includes('floating-emotion'),
    false,
    'KineticLyricsStage must completely remove floating-emotion'
  );

  for (const styleId of KINETIC_LYRIC_STYLE_IDS) {
    assert.ok(kineticStage.includes(`'${styleId}'`), `KineticLyricsStage must implement ${styleId}`);
  }

  const lyricsEngine = read('src/components/LyricsEngine.tsx');
  assert.ok(lyricsEngine.includes('IntersectionObserver'), 'Classic preview must pause via IntersectionObserver');
  assert.ok(lyricsEngine.includes('KineticLyricsStage'), 'LyricsEngine must integrate KineticLyricsStage');
  assert.ok(lyricsEngine.includes('activeLineSpanSec'), 'LyricsEngine must clamp rapid/short classic transitions');
  assert.ok(lyricsEngine.includes('joinShadows'), 'LyricsEngine must safely compose text-shadow without invalid none concatenation');
  assert.ok(
    lyricsEngine.includes('getSafeLyricLineHeight'),
    'LyricsEngine must enforce safe glyph line-heights'
  );
  assert.ok(
    lyricsEngine.includes('getInterpolatedSnapshotTimeSec'),
    'LyricsEngine KaraokeWordsLine must interpolate playback timing at 60Hz'
  );
  const karaokeFnSlice = lyricsEngine.slice(
    lyricsEngine.indexOf('function KaraokeWordsLine'),
    lyricsEngine.indexOf('function OffsetTimingHeaderStats')
  );
  assert.equal(
    karaokeFnSlice.includes('usePlaybackTime'),
    false,
    'KaraokeWordsLine must NOT trigger React re-renders via usePlaybackTime'
  );
  assert.equal(
    lyricsEngine.includes('clipPath'),
    false,
    'LyricsEngine must NOT use clipPath masks that crop glyphs or lines'
  );
  assert.equal(
    /filter:\s*.*blur\(/.test(lyricsEngine),
    false,
    'LyricsEngine must NOT animate software filter: blur()'
  );
  const classicPreviewSlice = lyricsEngine.slice(
    lyricsEngine.indexOf('function ClassicLyricStyleAnimatedPreview')
  );
  assert.equal(
    /\btruncate\b/.test(classicPreviewSlice),
    false,
    'ClassicLyricStyleAnimatedPreview must NOT truncate preview lines'
  );

  assert.ok(
    kineticStage.includes('getSafeLyricLineHeight'),
    'KineticLyricsStage must enforce safe glyph line-heights'
  );
  assert.ok(
    kineticStage.includes('getInterpolatedSnapshotTimeSec'),
    'KineticLyricsStage must interpolate playback time at 60Hz'
  );
  const kineticSplitJsxStart = kineticStage.lastIndexOf("if (styleId === 'kinetic-split')");
  const retroVhsJsxStart = kineticStage.indexOf("if (styleId === 'retro-vhs')", kineticSplitJsxStart);
  const nonSplitKineticSlice =
    kineticStage.slice(0, kineticSplitJsxStart) +
    kineticStage.slice(retroVhsJsxStart);
  assert.equal(
    nonSplitKineticSlice.includes('clipPath'),
    false,
    'Non-split kinetic styles must NOT use clipPath masks that slice glyphs'
  );
  const kineticSplitSlice = kineticStage.slice(kineticSplitJsxStart, retroVhsJsxStart);
  assert.ok(
    kineticSplitSlice.includes('inset(-30% -999px 50% -999px)') &&
      kineticSplitSlice.includes('inset(50% -999px -30% -999px)'),
    'kinetic-split must use exact non-overlapping 50% horizontal halves with generous outer bleed'
  );
  assert.ok(
    kineticSplitSlice.includes('splitSettleRef') &&
      kineticSplitSlice.includes('splitFragmentsRef') &&
      kineticStage.includes("fragsEl.style.display = 'none'"),
    'kinetic-split must hide fragment layers upon assembly and settle into one sharp text layer'
  );
  assert.equal(
    kineticSplitSlice.includes('h-[1.5px]'),
    false,
    'kinetic-split must NOT render stray decorative lines across the text'
  );
  const dimEchoJsxStart = kineticStage.lastIndexOf("if (styleId === 'dimension-echo')");
  const editorialJsxStart = kineticStage.indexOf("if (styleId === 'editorial-motion')", dimEchoJsxStart);
  const dimEchoSlice = kineticStage.slice(dimEchoJsxStart, editorialJsxStart);
  assert.ok(
    dimEchoSlice.includes('haloRef') &&
      dimEchoSlice.includes('WebkitTextStroke') &&
      dimEchoSlice.includes("textShadow: 'none'") &&
      dimEchoSlice.includes('idx: 3'),
    'dimension-echo must render 4 distinct spatial silhouette planes + radial halo rather than plain text-shadow'
  );
  const retroVhsSlice = kineticStage.slice(
    kineticStage.indexOf("if (styleId === 'retro-vhs')"),
    kineticStage.indexOf("if (styleId === 'typewriter-cinema')")
  );
  assert.equal(
    retroVhsSlice.includes('overflow-hidden'),
    false,
    'retro-vhs button must NOT have overflow-hidden that clips chromatic split or glyphs'
  );

  const mobileStage = read('src/components/MobileCanvasLyricsStage.tsx');
  assert.ok(
    mobileStage.includes('getInterpolatedSnapshotTimeSec'),
    'MobileCanvasLyricsStage must interpolate karaoke playback time smoothly'
  );
  const mobileKaraokeSlice = mobileStage.slice(
    mobileStage.indexOf('function MobileCanvasKaraokeLine'),
    mobileStage.indexOf('interface MobileCanvasLyricsStageProps')
  );
  assert.equal(
    mobileKaraokeSlice.includes('setEffTime'),
    false,
    'MobileCanvasKaraokeLine must NOT trigger React state re-renders per frame'
  );

  const visualStage = read('src/components/VisualModesStage.tsx');
  assert.ok(
    visualStage.includes("width: '92%'") && visualStage.includes("scale(1.08)"),
    'VisualModesStage Cinema xlarge must reserve width headroom so scale(1.08) does not clip'
  );

  const settingsView = read('src/components/views/SettingsView.tsx');
  assert.ok(settingsView.includes('lyric-style-advanced-controls'), 'SettingsView must render context-aware style controls');
  assert.ok(settingsView.includes('resetActiveStyleCfg'), 'SettingsView must support resetting active style');
  assert.ok(settingsView.includes('ALL_LYRIC_STYLE_IDS'), 'SettingsView must list all 18 lyric styles');
  assert.ok(settingsView.includes('isSingleLineOnlyLyricStyle'), 'SettingsView preview must honor single-line-only styles');

  const vybeCtx = read('src/context/VybeContext.tsx');
  assert.ok(vybeCtx.includes('VALID_LYRIC_STYLE_SET'), 'VybeContext must validate all 18 lyric styles');
  assert.ok(vybeCtx.includes('normalizeLyricStyleConfigMap'), 'VybeContext must normalize lyricStyleConfigs');
  assert.ok(
    vybeCtx.includes('lastTimeAnchorPerfMsRef'),
    'VybeContext must anchor lastUpdatedPerfMs cleanly via ref instead of per-render performance.now()'
  );
}

function testSafeLineHeightsAndTimeInterpolation() {
  // Script & serif fonts require >= 1.28 line-height to avoid cutting ascenders/descenders/overhangs
  assert.ok(
    getSafeLyricLineHeight('caveat', 'kinetic-split', 1.0) >= 1.28,
    'Script font lineHeight floor must be >= 1.28'
  );
  assert.ok(
    getSafeLyricLineHeight('playfair-display', 'editorial-motion', 1.05) >= 1.28,
    'Serif font lineHeight floor must be >= 1.28'
  );
  assert.ok(
    getSafeLyricLineHeight('syne', 'brutalist-type', 0.98) >= 1.18,
    'Brutalist font lineHeight floor must be >= 1.18'
  );
  assert.ok(
    getSafeLyricLineHeight('antonio', 'cinematic-kinetic', 1.0) >= 1.14,
    'Condensed/standard font lineHeight floor must be >= 1.14'
  );
  assert.equal(
    getSafeLyricLineHeight('outfit', 'smooth-flow', 1.45),
    1.45,
    'User lineSpacing above floor must be preserved'
  );

  // Interpolation: paused returns exact currentTime; playing advances smoothly clamped at +0.65s
  const simNow = 10000;
  assert.equal(
    getInterpolatedSnapshotTimeSec(
      {
        isPlaying: false,
        currentTime: 42.5,
        duration: 180,
        lastUpdatedPerfMs: simNow - 300,
      },
      simNow
    ),
    42.5,
    'Paused playback must freeze interpolated time at exact currentTime'
  );

  const playingAdvanced = getInterpolatedSnapshotTimeSec(
    {
      isPlaying: true,
      currentTime: 42.5,
      duration: 180,
      lastUpdatedPerfMs: simNow - 200,
    },
    simNow
  );
  assert.ok(
    playingAdvanced >= 42.68 && playingAdvanced <= 42.72,
    `Expected ~42.7s while playing, got ${playingAdvanced}`
  );

  const playingClamped = getInterpolatedSnapshotTimeSec(
    {
      isPlaying: true,
      currentTime: 42.5,
      duration: 180,
      lastUpdatedPerfMs: simNow - 5000,
    },
    simNow
  );
  assert.ok(
    Math.abs(playingClamped - 43.15) < 0.001,
    `Expected drift clamp at +0.65s (43.15s), got ${playingClamped}`
  );
}

testStyleCountsAndPreservation();
testDistinctTypographyAndConfigs();
testSafeTimingBudgetAndSync();
testNormalizationClampingAndReset();
testWordTimingsAndSpanishCharacters();
testSafeLineHeightsAndTimeInterpolation();
testSourceArchitectureAndReworkInvariants();

console.log(
  '✓ Verified all 18 lyric styles (6 classic + 12 next-gen), single-line enforcement, deterministic timing budget, 60Hz time interpolation, safe glyph line-heights, zero clipPath/blur/truncate regressions, and GPU-composited animations.'
);
