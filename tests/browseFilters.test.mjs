import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyClientSideBrowseFilters,
  browseAllInstalled,
  normalizeBrowseFilter
} from '../.kitts-test-dist/browseFilters.js';

test('browseFilters normalizes filters, applies client-side fallback, and bounds concurrency/timeout', async () => {
  const norm = normalizeBrowseFilter({
    genres: [' Fantasy ', ''],
    includeTags: [' magic '],
    excludeTags: [' harem '],
    status: 'Ongoing',
    sort: 'A–Z'
  });
  assert.deepEqual(norm.genres, ['Fantasy']);

  const res = await browseAllInstalled(
    [
      {
        id: 'p1',
        name: 'Source One',
        fetchNovels: async () => [
          {
            id: '1',
            name: 'Zebra',
            path: '/z',
            pluginId: 'p1',
            sourceName: 'Source One',
            genres: ['Fantasy'],
            tags: ['magic'],
            status: 'Ongoing'
          },
          {
            id: '2',
            name: 'Alpha',
            path: '/a',
            pluginId: 'p1',
            sourceName: 'Source One',
            genres: ['Fantasy'],
            tags: ['magic', 'harem'],
            status: 'Ongoing'
          }
        ]
      },
      {
        id: 'p_slow',
        name: 'Slow Source',
        fetchNovels: async () => new Promise((r) => setTimeout(() => r([]), 200))
      }
    ],
    norm,
    { concurrency: 3, timeoutMs: 40 }
  );

  assert.equal(res.failedPlugins.length, 1);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].name, 'Zebra');
  assert.equal(res.items[0].sourceBadge, 'Source One');
  assert.equal(applyClientSideBrowseFilters(res.items, norm).length, 1);
});
