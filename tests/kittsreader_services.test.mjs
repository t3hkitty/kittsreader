import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectCloudflareChallenge,
  retryAfterWebViewClear
} from '../.kitts-test-dist/cloudflareDetector.js';
import { runBatchEpubExport } from '../.kitts-test-dist/batchEpubExport.js';
import {
  BatchDownloadQueue,
  DEFAULT_AUTO_DOWNLOAD_ON_HEART
} from '../.kitts-test-dist/batchDownloadQueue.js';
import { browseAllInstalled } from '../.kitts-test-dist/multiExtensionBrowse.js';

test('cloudflareDetector detects 403/503/429 and CF markers, and retries after WebView clear', async () => {
  const clean = detectCloudflareChallenge({
    pluginId: 'src_a',
    sourceName: 'Source A',
    url: 'https://source-a.example/ch1',
    status: 200,
    body: '<p>Chapter 1</p>'
  });
  assert.equal(clean, null);

  const cf = detectCloudflareChallenge({
    pluginId: 'src_a',
    sourceName: 'Source A',
    url: 'https://source-a.example/ch1',
    status: 403,
    headers: { 'CF-RAY': '12345' },
    body: '<title>Just a moment...</title>'
  });
  assert.ok(cf);
  assert.equal(cf.bannerText, 'Cloudflare detected on Source A — Open WebView');

  const retried = await retryAfterWebViewClear(async () => 'ok-after-cookie');
  assert.equal(retried, 'ok-after-cookie');
});

test('batchEpubExport exports sequentially, skips existing, and isolates failures', async () => {
  const exported = [];
  const res = await runBatchEpubExport(
    [
      { id: 1, name: 'Book 1', pluginId: 'p1' },
      { id: 2, name: 'Book 2', pluginId: 'p1' },
      { id: 3, name: 'Book 3', pluginId: 'p1' }
    ],
    {
      safDirectoryUri: 'content://saf/epubs',
      existsInSaf: async (_dir, novel) => novel.id === 1,
      exportSingleEpub: async (_dir, novel) => {
        if (novel.id === 2) throw new Error('Disk full');
        exported.push(novel.id);
      }
    }
  );

  assert.deepEqual(res.skipped, [1]);
  assert.deepEqual(res.succeeded, [3]);
  assert.equal(res.failed.length, 1);
  assert.equal(res.failed[0].novelId, 2);
});

test('BatchDownloadQueue skips downloaded chapters, isolates Cloudflare, and chains autoExportEpub', async () => {
  assert.equal(DEFAULT_AUTO_DOWNLOAD_ON_HEART.enabled, false);
  const queue = new BatchDownloadQueue();
  const downloaded = [];

  const res = await queue.run(
    [
      {
        id: 10,
        name: 'Cloudflare Novel',
        pluginId: 'p_cf',
        chapters: [{ id: 101, name: 'Ch 1', isDownloaded: false }]
      },
      {
        id: 20,
        name: 'Clean Novel',
        pluginId: 'p_ok',
        chapters: [
          { id: 201, name: 'Ch 1', isDownloaded: true },
          { id: 202, name: 'Ch 2', isDownloaded: false }
        ]
      }
    ],
    {
      downloadChapter: async (novel, ch) => {
        if (novel.id === 10) throw new Error('CF_403');
        downloaded.push(`${novel.id}:${ch.id}`);
      },
      detectChallenge: (err, novel) =>
        String(err).includes('CF_403')
          ? detectCloudflareChallenge({
              pluginId: novel.pluginId,
              sourceName: 'CF Source',
              url: 'https://cf.example/101',
              status: 403,
              body: 'Just a moment...'
            })
          : null,
      autoExportEpub: {
        safDirectoryUri: 'content://saf/epubs',
        existsInSaf: async () => false,
        exportSingleEpub: async () => {}
      }
    }
  );

  assert.equal(res.cloudflareFlagged.length, 1);
  assert.deepEqual(res.completedNovelIds, [20]);
  assert.equal(res.skippedChapters, 1);
  assert.equal(res.downloadedChapters, 1);
  assert.deepEqual(res.epubExportResult?.succeeded, [20]);
});

test('browseAllInstalled enforces concurrency/timeout, client-side filtering, and sorting', async () => {
  const res = await browseAllInstalled(
    [
      {
        id: 'p1',
        name: 'Source One',
        fetchNovels: async () => [
          {
            id: '1',
            name: 'Zebra Story',
            path: '/z',
            pluginId: 'p1',
            sourceName: 'Source One',
            genres: ['Fantasy'],
            tags: ['magic'],
            status: 'Ongoing'
          },
          {
            id: '2',
            name: 'Alpha Story',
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
    {
      genres: ['Fantasy'],
      includeTags: ['magic'],
      excludeTags: ['harem'],
      status: 'Ongoing',
      sort: 'A-Z'
    },
    { concurrency: 2, timeoutMs: 50 }
  );

  assert.equal(res.failedPlugins.length, 1);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].name, 'Zebra Story');
  assert.equal(res.items[0].sourceBadge, 'Source One');
});
