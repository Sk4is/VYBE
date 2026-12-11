import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db, ensureDatabaseReady, pool, users } from '../server/db.ts';
import {
  consumePendingSpotifyAuth,
  deleteUserSpotifyConnection,
  getUserSpotifyConnection,
  savePendingSpotifyAuth,
  upsertUserSpotifyConnection,
} from '../server/userData.ts';
import { getRegisteredProviders } from '../src/services/musicProvider.ts';
import {
  normalizeSpotifyTier,
  setSpotifyClientCacheScope,
} from '../src/services/spotifyProvider.ts';
import { translate } from '../src/i18n/translations.ts';
import { SpotifyStatusInfo } from '../src/types/music.ts';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function makeSpotifyStatus(
  overrides: Partial<SpotifyStatusInfo> = {}
): SpotifyStatusInfo {
  return {
    configured: true,
    hasClientId: true,
    hasRedirectUri: true,
    authenticated: true,
    userId: 'sp-test-user',
    displayName: 'Test Listener',
    product: 'free',
    subscriptionTier: 'free',
    capabilities: {
      canSearchCatalog: true,
      canBrowseLibrary: true,
      canStreamFullTracks: false,
      canUseWebPlaybackSdk: false,
      canUseConnectPlayback: false,
      canPlayTrackPreviews: true,
    },
    apiAccessError: null,
    developerModeLimited: false,
    avatarUrl: null,
    expiresAt: Date.now() + 3600_000,
    grantedScopes: ['user-read-private', 'user-read-email'],
    canPersonalize: true,
    canModifyLibrary: false,
    canFollow: false,
    canModifyPlaylists: false,
    canUploadPlaylistImage: false,
    needsScopeReconnect: false,
    callbackPath: '/auth/spotify/callback',
    redirectOrigin: 'http://localhost:3000',
    missingEnvVars: [],
    reason: null,
    requiredEnvVars: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_REDIRECT_URI'],
    ...overrides,
  };
}

async function testMultiUserDatabaseIsolation() {
  await ensureDatabaseReady();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const userA = `test-vybe-a-${suffix}`;
  const userB = `test-vybe-b-${suffix}`;
  const now = Date.now();

  try {
    await db.insert(users).values([
      {
        id: userA,
        email: `${userA}@example.invalid`,
        displayName: 'Test User A',
        passwordHash: '',
        recoveryKeyHash: '',
        avatarColor: '#4A3BD1',
        avatarUpdatedAt: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: userB,
        email: `${userB}@example.invalid`,
        displayName: 'Test User B',
        passwordHash: '',
        recoveryKeyHash: '',
        avatarColor: '#2563EB',
        avatarUpdatedAt: 0,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    // 1. Bind independent Spotify accounts to User A and User B
    await upsertUserSpotifyConnection(
      userA,
      {
        accessToken: 'tok-user-a-access',
        refreshToken: 'tok-user-a-refresh',
        expiresAt: now + 3600_000,
        scope: 'user-read-private user-read-email',
        userId: 'sp_owner_sk4is_sim',
        displayName: 'SK4IS',
        product: 'premium',
        country: 'ES',
        avatarUrl: null,
      },
      { replaceProfile: true }
    );

    await upsertUserSpotifyConnection(
      userB,
      {
        accessToken: 'tok-user-b-access',
        refreshToken: 'tok-user-b-refresh',
        expiresAt: now + 3600_000,
        scope: 'user-read-private user-read-email',
        userId: 'sp_second_user_free',
        displayName: 'Elena Free',
        product: 'free',
        country: 'MX',
        avatarUrl: null,
      },
      { replaceProfile: true }
    );

    const connA = await getUserSpotifyConnection(userA);
    const connB = await getUserSpotifyConnection(userB);
    assert.ok(connA && connB, 'Both VYBE users must store independent Spotify connections');
    assert.equal(connA.userId, 'sp_owner_sk4is_sim');
    assert.equal(connA.displayName, 'SK4IS');
    assert.equal(connA.product, 'premium');
    assert.equal(connA.accessToken, 'tok-user-a-access');

    assert.equal(connB.userId, 'sp_second_user_free');
    assert.equal(connB.displayName, 'Elena Free');
    assert.equal(connB.product, 'free');
    assert.equal(connB.accessToken, 'tok-user-b-access');

    // 2. Switching User B's Spotify account (replaceProfile: true without refreshToken)
    // must wipe old refresh token if spotifyUserId changed, and never affect User A
    await upsertUserSpotifyConnection(
      userB,
      {
        accessToken: 'tok-user-b-switched-access',
        expiresAt: now + 3600_000,
        scope: 'user-read-private',
        userId: 'sp_third_user_switched',
        displayName: 'Elena Alt',
        product: 'open',
        country: 'MX',
        avatarUrl: null,
      },
      { replaceProfile: true }
    );
    const switchedB = await getUserSpotifyConnection(userB);
    const untouchedA = await getUserSpotifyConnection(userA);
    assert.equal(switchedB?.userId, 'sp_third_user_switched');
    assert.equal(switchedB?.refreshToken, undefined);
    assert.equal(untouchedA?.userId, 'sp_owner_sk4is_sim');
    assert.equal(untouchedA?.refreshToken, 'tok-user-a-refresh');

    // 3. Pending OAuth PKCE state is bound strictly to initiating vybeUserId and single-use
    const pkceState = `state-${suffix}`;
    await savePendingSpotifyAuth({
      state: pkceState,
      vybeUserId: userB,
      codeVerifier: 'verifier-secret-xyz',
      redirectUri: 'http://localhost:3000/auth/spotify/callback',
      openerOrigin: 'http://localhost:3000',
      createdAt: now,
    });
    const consumed = await consumePendingSpotifyAuth(pkceState);
    assert.equal(consumed?.vybeUserId, userB);
    assert.equal(consumed?.codeVerifier, 'verifier-secret-xyz');
    const replay = await consumePendingSpotifyAuth(pkceState);
    assert.equal(replay, null, 'PKCE OAuth state must be single-use');

    // 4. Disconnecting User B removes only User B's Spotify record
    await deleteUserSpotifyConnection(userB);
    assert.equal(await getUserSpotifyConnection(userB), null);
    assert.equal((await getUserSpotifyConnection(userA))?.userId, 'sp_owner_sk4is_sim');
  } finally {
    await deleteUserSpotifyConnection(userA).catch(() => {});
    await deleteUserSpotifyConnection(userB).catch(() => {});
    await db.delete(users).where(eq(users.id, userA)).catch(() => {});
    await db.delete(users).where(eq(users.id, userB)).catch(() => {});
  }
}

function testTierDetectionCapabilitiesAndCacheScoping() {
  // 1. Tier normalization handles 'premium', 'free', 'open', and unauthenticated safely
  assert.equal(
    normalizeSpotifyTier(makeSpotifyStatus({ product: 'premium', subscriptionTier: 'premium' })),
    'premium'
  );
  assert.equal(
    normalizeSpotifyTier(makeSpotifyStatus({ product: 'free', subscriptionTier: undefined })),
    'free'
  );
  assert.equal(
    normalizeSpotifyTier(makeSpotifyStatus({ product: 'open', subscriptionTier: undefined })),
    'free'
  );
  assert.equal(
    normalizeSpotifyTier(makeSpotifyStatus({ authenticated: false, product: 'premium', subscriptionTier: 'premium' })),
    'unknown'
  );

  // 2. Registered provider capability details differentiate Free vs Premium vs Dev Mode 403
  const freeProviders = getRegisteredProviders(
    makeSpotifyStatus({ product: 'free', subscriptionTier: 'free', displayName: 'Free User' }),
    false
  );
  const spFree = freeProviders.find((p) => p.id === 'spotify');
  assert.ok(spFree);
  assert.equal(spFree.requiresSubscription, false);
  assert.equal(spFree.capabilityDetails.search, true);
  assert.equal(spFree.capabilityDetails.playback, true);
  assert.ok(spFree.description.includes('30-second previews'));

  const premiumProviders = getRegisteredProviders(
    makeSpotifyStatus({
      product: 'premium',
      subscriptionTier: 'premium',
      displayName: 'Premium User',
      capabilities: {
        canSearchCatalog: true,
        canBrowseLibrary: true,
        canStreamFullTracks: true,
        canUseWebPlaybackSdk: true,
        canUseConnectPlayback: true,
        canPlayTrackPreviews: true,
      },
    }),
    true
  );
  const spPremium = premiumProviders.find((p) => p.id === 'spotify');
  assert.ok(spPremium);
  assert.equal(spPremium.requiresSubscription, true);
  assert.equal(spPremium.capabilityDetails.playback, true);
  assert.ok(spPremium.description.includes('Web Playback SDK active'));

  const devModeProviders = getRegisteredProviders(
    makeSpotifyStatus({
      developerModeLimited: true,
      apiAccessError: {
        code: 'SPOTIFY_DEV_MODE_RESTRICTED',
        message: 'HTTP 403 allowlist error',
        updatedAt: Date.now(),
      },
    }),
    false
  );
  const spBlocked = devModeProviders.find((p) => p.id === 'spotify');
  assert.ok(spBlocked);
  assert.equal(spBlocked.capabilityDetails.search, false);
  assert.equal(spBlocked.capabilityDetails.metadata, false);
  assert.ok(spBlocked.description.includes('Developer Mode'));

  // 3. Client cache scope setter accepts user+spotify tuple cleanly without throwing
  setSpotifyClientCacheScope('vybe-u1', 'sp-1');
  setSpotifyClientCacheScope('vybe-u2', 'sp-2');
  setSpotifyClientCacheScope(null, null);
}

function testServerOAuthIsolationDevModeAndPremiumGuards() {
  const serverSrc = readProjectFile('server.ts');

  // Forces Spotify login/consent account prompt so shared browser sessions never auto-approve owner SK4IS
  assert.ok(
    serverSrc.includes("authUrl.searchParams.set('show_dialog', 'true')"),
    'OAuth authorize URL must set show_dialog=true'
  );

  // Scopes home/discover/carousel caches by BOTH vybeUserId (sid) and spAccountKey
  assert.ok(
    serverSrc.includes('`sp:home:${sid}:${spAccountKey}:${market}`') &&
      serverSrc.includes('`sp:discover:${sid}:${spAccountKey}:${market}`') &&
      serverSrc.includes('`sp:carousel-pool:${sid}:${spAccountKey}:${market}`'),
    'Spotify catalog & personalization caches must be scoped per VYBE user ID and Spotify account ID'
  );

  // Maps HTTP 403 allowlist / /v1/me errors cleanly to SPOTIFY_DEV_MODE_RESTRICTED
  assert.ok(
    serverSrc.includes("errorCode: 'SPOTIFY_DEV_MODE_RESTRICTED'") &&
      serverSrc.includes('developerModeLimited: devModeBlocked'),
    'Server must classify Developer Mode HTTP 403 accurately and expose developerModeLimited conditionally'
  );

  // Capabilities object uses canonical SpotifyCapabilitiesInfo fields
  for (const field of [
    'canSearchCatalog',
    'canBrowseLibrary',
    'canStreamFullTracks',
    'canUseWebPlaybackSdk',
    'canUseConnectPlayback',
    'canPlayTrackPreviews',
  ]) {
    assert.ok(
      serverSrc.includes(`${field}:`),
      `Server status capabilities must include ${field}`
    );
  }

  // Callback 403/401 clears any stale connection for pending.vybeUserId
  assert.ok(
    serverSrc.includes('clearSpotifyCachesForUser(pending.vybeUserId);') &&
      serverSrc.includes('deleteUserSpotifyConnection(pending.vybeUserId)'),
    'OAuth callback must clean stale user connection on 403/401 rejection'
  );

  // All Connect mutation endpoints gate on requireSpotifyPremiumSession -> 403 SPOTIFY_PREMIUM_REQUIRED
  assert.ok(
    serverSrc.includes("errorCode: 'SPOTIFY_PREMIUM_REQUIRED'") ||
      serverSrc.includes("'SPOTIFY_PREMIUM_REQUIRED'"),
    'Server must enforce SPOTIFY_PREMIUM_REQUIRED on Free accounts'
  );
  const premiumGuardMatches = serverSrc.match(/await requireSpotifyPremiumSession\(req\);/g) || [];
  assert.ok(
    premiumGuardMatches.length >= 9,
    `Expected requireSpotifyPremiumSession on all Connect player mutation endpoints (found ${premiumGuardMatches.length})`
  );

  // /api/spotify/player/state reports real currently_playing_type === 'ad' without spoofing
  assert.ok(
    serverSrc.includes("data?.currently_playing_type === 'ad'") &&
      serverSrc.includes('isAdPlaying: true') &&
      serverSrc.includes("currentlyPlayingType: 'ad'"),
    'Server player state endpoint must detect live Spotify ads via currently_playing_type'
  );
}

function testAdUiPlaybackAndTierSurfaces() {
  // Translations exist in both EN and ES
  assert.ok(!translate('en', 'player.adPlaying').startsWith('player.'));
  assert.ok(!translate('es', 'player.adPlaying').startsWith('player.'));
  assert.ok(!translate('en', 'account.spotifyDevModeTitle').startsWith('account.'));
  assert.ok(!translate('es', 'account.spotifyDevModeTitle').startsWith('account.'));
  assert.ok(!translate('en', 'account.spotifyTierFreeSummary').startsWith('account.'));
  assert.ok(!translate('es', 'account.spotifyTierFreeSummary').startsWith('account.'));

  const vybeCtxSrc = readProjectFile('src/context/VybeContext.tsx');
  assert.ok(
    vybeCtxSrc.includes('setSpotifyClientCacheScope(') &&
      vybeCtxSrc.includes('userRef.current?.id ?? null') &&
      vybeCtxSrc.includes('st.authenticated ? st.userId ?? null : null') &&
      vybeCtxSrc.includes('adState') &&
      vybeCtxSrc.includes('isSpotifyFree') &&
      vybeCtxSrc.includes('isSpotifyPremium'),
    'VybeContext must scope Spotify client caches per user+spotifyUserId and expose tier + adState'
  );

  // Replay tracker pauses heartbeat accumulation during ad playback
  assert.ok(
    vybeCtxSrc.includes('if (!isPlaying || adState.active)'),
    'Replay time tracking must pause during live Spotify advertisements'
  );

  // MediaSession suppresses track artwork & title during live Spotify ads
  const mediaHookSrc = readProjectFile('src/hooks/useMobileMediaSession.ts');
  assert.ok(
    mediaHookSrc.includes('if (ad?.active)') &&
      mediaHookSrc.includes('artwork: []') &&
      mediaHookSrc.includes("artist: 'Spotify'"),
    'MediaSession must replace song cover/title with ad label and empty artwork during Spotify ads'
  );

  // Every player & visual surface renders SpotifyAdArtwork / guards track controls during ads
  for (const componentPath of [
    'src/components/PlaybackBar.tsx',
    'src/components/MobileNowPlaying.tsx',
    'src/components/NowPlayingCard.tsx',
    'src/components/AetherStage.tsx',
    'src/components/NocturneStage.tsx',
    'src/components/AlbumCarousel3D.tsx',
    'src/components/OrbitPlayer.tsx',
    'src/components/VisualModesStage.tsx',
    'src/components/LyricsEngine.tsx',
  ]) {
    const src = readProjectFile(componentPath);
    assert.ok(
      src.includes('SpotifyAdArtwork') && src.includes('adState'),
      `${componentPath} must support live Spotify advertisement state via SpotifyAdArtwork and adState`
    );
  }

  // AccountModal, SettingsView, MusicSourceSelector surface tier details + Dev Mode alert + Free Connect notice
  const accountSrc = readProjectFile('src/components/AccountModal.tsx');
  assert.ok(
    accountSrc.includes('spotifyTierFreeSummary') &&
      accountSrc.includes('spotify-dev-mode-alert') &&
      accountSrc.includes('spotifyCapFullPlayback'),
    'AccountModal must display tier summary, capability checklist, and Developer Mode alert'
  );

  const settingsSrc = readProjectFile('src/components/views/SettingsView.tsx');
  assert.ok(
    settingsSrc.includes('spotifyTierFreeSummary') &&
      settingsSrc.includes('player.freeConnectNotice') &&
      settingsSrc.includes('spotifyDevModeTitle'),
    'SettingsView must display tier capabilities, Developer Mode alert, and Free Connect notice'
  );

  const sourceSelectorSrc = readProjectFile('src/components/MusicSourceSelector.tsx');
  assert.ok(
    sourceSelectorSrc.includes('isSpotifyPremium') &&
      sourceSelectorSrc.includes('spotifyDevModeTitle'),
    'MusicSourceSelector must display tier and Developer Mode access context'
  );
}

async function main() {
  try {
    await testMultiUserDatabaseIsolation();
    testTierDetectionCapabilitiesAndCacheScoping();
    testServerOAuthIsolationDevModeAndPremiumGuards();
    testAdUiPlaybackAndTierSurfaces();
    console.log(
      'ALL SPOTIFY MULTI-USER ISOLATION, FREE/PREMIUM TIER, DEV MODE 403 & LIVE AD CHECKS PASSED'
    );
  } finally {
    if (pool && typeof (pool as { end?: () => Promise<void> }).end === 'function') {
      await (pool as { end: () => Promise<void> }).end().catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
