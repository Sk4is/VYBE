import assert from 'node:assert/strict';
import { computePlaybackCapsuleLayoutPlan } from '../src/utils/playbackBarLayout';
import {
  DEFAULT_LAYOUT_GEOMETRIES,
  LAYOUT_PRESETS,
  MODULE_CONSTRAINTS,
  createDefaultPlaybackBarConfig,
} from '../src/data/layoutPresets';
import {
  computeResponsivePanelPlacement,
  computeResponsiveViewportProfile,
  shouldOverlayQueue,
} from '../src/utils/responsiveLayout';
import {
  buildHubUpNextEntries,
  buildPersonalDiscoveryFeed,
  clearHubMemCaches,
  formatCompactCount,
  getCachedHubAlbumDetail,
  getCachedHubArtistProfile,
  setCachedHubAlbumDetail,
  setCachedHubArtistProfile,
} from '../src/utils/musicHubData';
import { normalizeVybeSettings } from '../src/context/VybeContext';
import {
  LayoutModuleId,
  LayoutPresetId,
  SpotifyAlbumDetailData,
  SpotifyArtistProfileData,
  Track,
} from '../src/types/music';

function testPlaybackCapsuleZeroOverlap() {
  const widths = [
    Math.round(1920 * 0.64),
    Math.round(1920 * 0.68),
    Math.round(1920 * 0.74),
    Math.round(1440 * 0.64),
    Math.round(1440 * 0.68),
    Math.round(1440 * 0.74),
    Math.round(1280 * 0.64),
    Math.round(1280 * 0.68),
    Math.round(1280 * 0.74),
    900,
    720,
    600,
    480,
  ];
  const languages: ('en' | 'es')[] = ['en', 'es'];
  const spacings: ('compact' | 'balanced' | 'spacious')[] = [
    'compact',
    'balanced',
    'spacious',
  ];

  for (const w of widths) {
    for (const language of languages) {
      for (const spacing of spacings) {
        for (const hasBadge of [false, true]) {
          const plan = computePlaybackCapsuleLayoutPlan({
            capsuleWidth: w,
            language,
            spacing,
            density: 'compact',
            hasCurrentTrack: true,
            spotifyAuthenticated: true,
            previewMode: false,
            hasActiveConnectDeviceBadge: hasBadge,
          });

          assert.ok(
            plan.estimatedActiveRightWidth <= plan.availableHalfColumnWidth - 12,
            `Right cluster overflow at w=${w}, lang=${language}, spacing=${spacing}, mode=${plan.mode}: activeRight=${plan.estimatedActiveRightWidth} > budget=${plan.availableHalfColumnWidth - 12}`
          );

          if (plan.mode === 'wide-centered') {
            assert.equal(plan.showInlineModes, true);
            assert.equal(plan.showFullTransport, true);
          } else if (plan.mode === 'condensed') {
            assert.equal(plan.showInlineModes, false);
            assert.equal(plan.showFullTransport, true);
          } else {
            assert.equal(plan.mode, 'compact');
            assert.equal(plan.showInlineModes, false);
            assert.equal(plan.showFullTransport, false);
          }
        }
      }
    }
  }

  // Orbit Player at 1440px condenses mode pill so Play/Pause stays at exact viewport center with zero collision
  const orbit1440 = computePlaybackCapsuleLayoutPlan({
    capsuleWidth: Math.round(1440 * 0.74),
    language: 'es',
    spacing: 'spacious',
    density: 'compact',
    hasCurrentTrack: true,
    spotifyAuthenticated: true,
    previewMode: false,
    hasActiveConnectDeviceBadge: true,
  });
  assert.equal(orbit1440.mode, 'condensed');
  assert.equal(orbit1440.showInlineModes, false);
  assert.equal(orbit1440.showInlineVolume, true);
  assert.ok(orbit1440.estimatedActiveRightWidth <= orbit1440.availableHalfColumnWidth - 12);

  const cinematic1920 = computePlaybackCapsuleLayoutPlan({
    capsuleWidth: Math.round(1920 * 0.74),
    language: 'en',
    spacing: 'balanced',
    density: 'compact',
    hasCurrentTrack: true,
    spotifyAuthenticated: true,
    previewMode: false,
    hasActiveConnectDeviceBadge: false,
  });
  assert.equal(cinematic1920.mode, 'wide-centered');
  assert.equal(cinematic1920.showInlineModes, true);

  // Verify every preset & desktop/tablet viewport keeps controls centered at 50% and zero right-cluster overflow
  const densities: ('compact' | 'expanded')[] = ['compact', 'expanded'];
  for (const w of [480, 620, 740, 900, 1024, 1280, 1440, 1920]) {
    for (const density of densities) {
      for (const spacing of spacings) {
        const plan = computePlaybackCapsuleLayoutPlan({
          capsuleWidth: w,
          language: 'es',
          spacing,
          density,
          hasCurrentTrack: true,
          spotifyAuthenticated: true,
          previewMode: false,
          hasActiveConnectDeviceBadge: true,
        });
        assert.ok(
          plan.estimatedActiveRightWidth <= plan.availableHalfColumnWidth - 12,
          `Centering collision risk at w=${w}, density=${density}, spacing=${spacing}: activeRight=${plan.estimatedActiveRightWidth} > budget=${plan.availableHalfColumnWidth - 12}`
        );
      }
    }
  }

  for (const preset of LAYOUT_PRESETS) {
    const controlsGeom = DEFAULT_LAYOUT_GEOMETRIES[preset.id].controls;
    assert.equal(
      controlsGeom?.xPct,
      50,
      `Preset ${preset.id} controls.xPct must remain anchored at 50% viewport center`
    );
    for (const [vw, vh] of [
      [1920, 1080],
      [1440, 900],
      [1280, 720],
      [1024, 768],
      [768, 1024],
      [640, 720],
    ]) {
      const profile = computeResponsiveViewportProfile(vw, vh, true);
      const placement = computeResponsivePanelPlacement({
        moduleId: 'controls',
        preset: preset.id,
        geom: controlsGeom!,
        hasCustomGeom: false,
        isEditingLayout: false,
        profile,
      });
      if (placement?.leftPct !== undefined) {
        assert.equal(
          placement.leftPct,
          50,
          `Responsive controls placement at ${vw}x${vh} (${preset.id}) must keep leftPct=50`
        );
      }
    }
  }
}

function testPresetBoundsAndNonOverlap() {
  const targetPresets: LayoutPresetId[] = [
    'orbit-player',
    'cinematic-minimal',
    'floating-studio',
    'music-hub',
  ];

  for (const presetId of targetPresets) {
    const meta = LAYOUT_PRESETS.find((p) => p.id === presetId);
    assert.ok(meta, `Missing preset meta for ${presetId}`);
    const geoms = DEFAULT_LAYOUT_GEOMETRIES[presetId];
    assert.ok(geoms, `Missing default geometries for ${presetId}`);

    const boxes: {
      id: LayoutModuleId;
      left: number;
      right: number;
      top: number;
      bottom: number;
    }[] = [];

    for (const modId of meta.modules) {
      const g = geoms[modId];
      assert.ok(g, `Missing default geometry for ${presetId}.${modId}`);
      const c = MODULE_CONSTRAINTS[modId];
      const wPct = g.wPct ?? 0;
      const hPct = g.hPct ?? 0;
      assert.ok(
        wPct >= c.minW && wPct <= c.maxW,
        `${presetId}.${modId} wPct=${wPct} outside [${c.minW}, ${c.maxW}]`
      );
      assert.ok(
        hPct >= c.minH && hPct <= c.maxH,
        `${presetId}.${modId} hPct=${hPct} outside [${c.minH}, ${c.maxH}]`
      );

      const left = g.xPct - wPct / 2;
      const right = g.xPct + wPct / 2;
      const top = g.yPct - hPct / 2;
      const bottom = g.yPct + hPct / 2;

      assert.ok(left >= 0 && right <= 100, `${presetId}.${modId} out of X bounds`);
      assert.ok(top >= 0 && bottom <= 100, `${presetId}.${modId} out of Y bounds`);

      boxes.push({ id: modId, left, right, top, bottom });
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapsX = a.left < b.right && a.right > b.left;
        const overlapsY = a.top < b.bottom && a.bottom > b.top;
        assert.ok(
          !(overlapsX && overlapsY),
          `Preset ${presetId} modules overlap: ${a.id} (${a.left}..${a.right}, ${a.top}..${a.bottom}) vs ${b.id} (${b.left}..${b.right}, ${b.top}..${b.bottom})`
        );
      }
    }

    const barCfg = createDefaultPlaybackBarConfig(presetId);
    assert.equal(barCfg.widthPct, 74);
  }
}

function testResponsiveLayoutPlacement() {
  const wideProfile = computeResponsiveViewportProfile(1920, 1080, true);
  assert.equal(
    computeResponsivePanelPlacement({
      moduleId: 'controls',
      preset: 'orbit-player',
      geom: DEFAULT_LAYOUT_GEOMETRIES['orbit-player'].controls!,
      hasCustomGeom: false,
      isEditingLayout: false,
      profile: wideProfile,
    }),
    null
  );

  // User-customized desktop layouts at >= 1200px landscape remain untouched
  const medProfile = computeResponsiveViewportProfile(1280, 800, true);
  assert.equal(
    computeResponsivePanelPlacement({
      moduleId: 'queue',
      preset: 'floating-studio',
      geom: DEFAULT_LAYOUT_GEOMETRIES['floating-studio'].queue!,
      hasCustomGeom: true,
      isEditingLayout: false,
      profile: medProfile,
    }),
    null
  );

  // At 1220x800 in Music Hub, right queue collapses into launcher and searchPanel widens cleanly
  const hubNarrowDesktop = computeResponsiveViewportProfile(1220, 800, true);
  assert.equal(shouldOverlayQueue('music-hub', hubNarrowDesktop), true);
  const queuePlacement = computeResponsivePanelPlacement({
    moduleId: 'queue',
    preset: 'music-hub',
    geom: DEFAULT_LAYOUT_GEOMETRIES['music-hub'].queue!,
    hasCustomGeom: false,
    isEditingLayout: false,
    profile: hubNarrowDesktop,
  });
  assert.deepEqual(queuePlacement, { hidden: true });

  const searchPlacement = computeResponsivePanelPlacement({
    moduleId: 'searchPanel',
    preset: 'music-hub',
    geom: DEFAULT_LAYOUT_GEOMETRIES['music-hub'].searchPanel!,
    hasCustomGeom: false,
    isEditingLayout: false,
    profile: hubNarrowDesktop,
  });
  assert.equal(searchPlacement?.leftPct, 60.5);
}

function makeTrack(id: string, title: string): Track {
  return {
    id,
    sourceType: 'spotify',
    spotifyId: id,
    title,
    artistName: `Artist ${id}`,
    albumTitle: `Album ${id}`,
    albumId: `alb-${id}`,
    artistId: `art-${id}`,
    trackNumber: 1,
    duration: 200,
    artwork: `https://example.com/${id}.jpg`,
    genre: 'Electronic',
    sourceLabel: 'Spotify',
    lyrics: null,
  };
}

function testMusicHubHelpersAndCache() {
  const t1 = makeTrack('1', 'Track One');
  const t2 = makeTrack('2', 'Track Two');
  const t3 = makeTrack('3', 'Track Three');
  const t4 = makeTrack('4', 'Track Four');
  const map = new Map<string, Track>([
    [t1.id, t1],
    [t2.id, t2],
    [t3.id, t3],
    [t4.id, t4],
  ]);

  const upNext = buildHubUpNextEntries({
    manualQueue: [
      {
        uid: 'm1',
        trackId: '4',
        addedAt: 1000,
        syncedRemote: false,
      },
    ],
    queue: ['1', '2', '3'],
    queueIndex: 0,
    getTrackById: (id) => map.get(id),
  });
  assert.deepEqual(
    upNext.map((e) => `${e.kind}:${e.track.id}`),
    ['manual:4', 'context:2', 'context:3']
  );

  const feed = buildPersonalDiscoveryFeed({
    discoverData: {
      freshTracks: [t1, t2],
      relatedArtistAlbums: [],
      newReleases: [],
      curatedShelves: [],
      topArtists: [],
      fetchedAt: 1000,
    },
    homeFeed: {
      savedAlbums: [
        {
          id: 'alb-1',
          spotifyId: 'alb-1',
          title: 'Album One',
          artistId: 'art-1',
          artistName: 'Artist 1',
          artists: [],
          primaryType: 'Album',
          releaseDate: '2025-01-01',
          artwork: 'https://example.com/a1.jpg',
          totalTracks: 10,
          externalUrl: null,
        },
      ],
      recentlyPlayed: [t2, t3],
      playlists: [],
      topTracks: [t1],
      topArtists: [],
      newReleases: [],
      needsScopeReconnect: false,
      grantedScopes: [],
    },
    recentlyPlayedHistory: [t4, t1],
    localAudioTracks: [],
    currentTrackId: '1',
  });
  // Excludes currentTrackId '1', prioritizes freshTracks then recentlyPlayed
  assert.equal(feed.tracks.some((t) => t.id === '1'), false);
  assert.ok(feed.tracks.some((t) => t.id === '4'));
  assert.equal(feed.albums[0].id, 'alb-1');

  assert.equal(formatCompactCount(1540000, 'en'), '1.5M');
  assert.equal(formatCompactCount(12000, 'en'), '12K');
  assert.equal(formatCompactCount(842, 'en'), '842');
  assert.equal(formatCompactCount(-1, 'en'), '0');

  clearHubMemCaches();
  for (let i = 0; i < 45; i++) {
    const profile: SpotifyArtistProfileData = {
      id: `a-${i}`,
      spotifyId: `a-${i}`,
      name: `Artist ${i}`,
      artwork: '',
      followers: 1000 + i,
      genres: ['Electronic'],
      externalUrl: null,
      popularTracks: [],
      albums: [],
      singlesAndEps: [],
      compilations: [],
      appearsOn: [],
      hasMorePrimary: false,
      hasMoreSecondary: false,
      isFollowing: null,
      followSupported: false,
    };
    setCachedHubArtistProfile(profile);

    const album: SpotifyAlbumDetailData = {
      id: `alb-${i}`,
      spotifyId: `alb-${i}`,
      title: `Album ${i}`,
      artistId: `a-${i}`,
      artistName: `Artist ${i}`,
      artists: [],
      primaryType: 'Album',
      albumType: 'Album',
      releaseDate: '2025-01-01',
      artwork: '',
      totalTracks: 0,
      totalDurationSec: 0,
      label: '',
      copyrights: [],
      externalUrl: null,
      tracks: [],
      isSaved: null,
      saveSupported: false,
    };
    setCachedHubAlbumDetail(album);
  }
  assert.equal(getCachedHubArtistProfile('a-0'), null);
  assert.equal(getCachedHubArtistProfile('a-44')?.name, 'Artist 44');
  assert.equal(getCachedHubAlbumDetail('alb-0'), null);
  assert.equal(getCachedHubAlbumDetail('alb-44')?.title, 'Album 44');
}

function testNeonSettingsPersistenceSafety() {
  const customInput = {
    layoutPreset: 'orbit-player' as const,
    activeCustomLayoutId: 'user-custom-1',
    customLayouts: [
      {
        id: 'user-custom-1',
        name: 'My Studio Layout',
        basePreset: 'floating-studio' as const,
        layouts: {
          clock: { xPct: 22, yPct: 18, wPct: 26, hPct: 16, visible: true },
          futureWidget: { customFlag: true, x: 10 },
        } as unknown as Record<string, never>,
        createdAt: 1700000000000,
        updatedAt: 1700000001000,
      },
    ],
    layoutsByPreset: {
      'orbit-player': {
        orbit: { xPct: 52, yPct: 48, wPct: 56, hPct: 60, visible: true },
      },
      'future-preset-v9': {
        customPanel: { xPct: 30, yPct: 40 },
      },
    } as Record<string, unknown>,
    mobileLayoutsByPreset: {
      'music-hub': {
        searchPanel: { xPct: 50, yPct: 55, wPct: 92, hPct: 48, visible: true },
      },
    },
    repeatQueue: true,
    unknownTopLevelPref: 'preserve-me',
  };

  const normalized = normalizeVybeSettings(
    customInput as unknown as Parameters<typeof normalizeVybeSettings>[0]
  );

  assert.equal(normalized.layoutPreset, 'orbit-player');
  assert.equal(normalized.activeCustomLayoutId, 'user-custom-1');
  assert.equal(normalized.customLayouts?.length, 1);
  assert.equal(normalized.customLayouts?.[0].name, 'My Studio Layout');
  assert.equal(
    normalized.layoutsByPreset['orbit-player']?.orbit?.xPct,
    52
  );
  assert.deepEqual(
    (normalized.layoutsByPreset as Record<string, unknown>)['future-preset-v9'],
    { customPanel: { xPct: 30, yPct: 40 } }
  );
  assert.equal(
    normalized.mobileLayoutsByPreset?.['music-hub']?.searchPanel?.hPct,
    48
  );
  assert.equal(normalized.repeatQueue, true);
  assert.equal(
    (normalized as unknown as Record<string, unknown>).unknownTopLevelPref,
    'preserve-me'
  );
}

testPlaybackCapsuleZeroOverlap();
testPresetBoundsAndNonOverlap();
testResponsiveLayoutPlacement();
testMusicHubHelpersAndCache();
testNeonSettingsPersistenceSafety();

console.log('ALL LAYOUT, PLAYBACK BAR, MUSIC HUB, AND PERSISTENCE TESTS PASSED');
