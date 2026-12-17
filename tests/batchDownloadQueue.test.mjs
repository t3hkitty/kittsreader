import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUTO_DOWNLOAD_ON_HEART,
  runBatchDownloadQueue
} from '../.kitts-test-dist/batchDownloadQueue.js';
import { detectCloudflareChallenge } from '../.kitts-test-dist/cloudflareDetector.js';

test('runBatchDownloadQueue skips downloaded chapters, isolates Cloudflare, and chains autoExportEpubAfterDownload', async () => {
  assert.equal(DEFAULT_AUTO_DOWNLOAD_ON_HEART.enabled, false);
  const downloaded = [];

  const res = await runBatchDownloadQueue(
    [
      {
        id: 10,
        name: 'CF Novel',
        pluginId: 'p_cf',
        chapters: [{ id: 101, name: 'Ch 1', isDownloaded: false }]
      },
      {
        id: 20,
        name: 'OK Novel',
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
      autoExportEpubAfterDownload: {
        safDirectoryUri: 'content://saf/epubs',
        existsInSaf: async () => false,
        exportSingleEpub: async () => {}
      }
    }
  );

  assert.equal(res.cloudflareFlagged.length, 1);
  assert.equal(res.cloudflareFlagged[0].actionLabel, 'Open WebView to Verify');
  assert.deepEqual(res.completedNovelIds, [20]);
  assert.equal(res.skippedChapters, 1);
  assert.equal(res.downloadedChapters, 1);
  assert.deepEqual(res.epubExportResult?.succeeded, ['OK Novel']);
});
