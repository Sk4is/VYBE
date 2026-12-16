import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function read(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

const rankingsViewSrc = read('src/components/views/RankingsView.tsx');
const albumDetailSrc = read('src/components/rankings/RankingsAlbumDetailView.tsx');
const appSrc = read('src/App.tsx');

// 1. Continuous viewport-level AlbumArtAtmosphere behind scrolling container in RankingsView
assert.ok(
  rankingsViewSrc.includes('testId="rankings-album-detail-atmosphere"'),
  'RankingsView must render viewport-wide AlbumArtAtmosphere behind the scroll container'
);
assert.ok(
  rankingsViewSrc.includes('isAlbumDetailOpen && selectedAlbum ? (\n          <div className="max-w-6xl mx-auto">\n            <RankingsAlbumDetailView'),
  'RankingsView must render RankingsAlbumDetailView directly without an outer vybe-glass box'
);

// 2. Dynamic bottom player + safe-area clearance in App.tsx & RankingsView.tsx
assert.ok(
  appSrc.includes("'--vybe-bottom-player-clearance'"),
  'App.tsx must dynamically measure and expose --vybe-bottom-player-clearance'
);
assert.ok(
  rankingsViewSrc.includes('var(--vybe-bottom-player-clearance'),
  'RankingsView scroll container must consume --vybe-bottom-player-clearance for mobile & desktop bottom spacing'
);

// 3. Unified single primary glass surface in RankingsAlbumDetailView without nested card cutoffs or overflow-hidden clipping
assert.ok(
  !albumDetailSrc.includes('<AlbumArtAtmosphere'),
  'RankingsAlbumDetailView must rely on the shared viewport-wide AlbumArtAtmosphere instead of a clipped inner background'
);
const rootTagMatch = albumDetailSrc.match(
  /data-testid=\{`rankings-album-detail-\$\{album\.canonicalAlbumKey\}`\}\s+className="([^"]+)"/
);
assert.ok(rootTagMatch, 'Missing root album detail container className');
assert.ok(
  !rootTagMatch[1].includes('overflow-hidden'),
  'Root album detail container must NOT use overflow-hidden so expanded reviews and shadows are never clipped'
);

// 4. Review section integrated cleanly inside same glass container without overflow-hidden or resize-none clipping
const reviewIdx = albumDetailSrc.indexOf('data-testid="rankings-album-review-section"');
assert.ok(reviewIdx > 0, 'Missing rankings-album-review-section');
assert.ok(
  albumDetailSrc.includes('data-testid="rankings-album-review-panel"'),
  'Missing rankings-album-review-panel'
);
assert.ok(
  !albumDetailSrc.slice(reviewIdx).includes('overflow-hidden'),
  'Review section must not apply overflow-hidden that could clip expanded notes'
);

console.log('verify-album-detail-continuity.ts: ALL CHECKS PASSED');
