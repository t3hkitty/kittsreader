import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BatchDownloadQueue,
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

test('BatchDownloadQueue clamps chapterConcurrency <= 2 and emits whole-queue progress snapshots', async () => {
  let active = 0;
  let maxActive = 0;
  const snapshots = [];

  const queue = new BatchDownloadQueue();
  const res = await queue.run(
    [
      {
        id: 1,
        name: 'Novel One',
        pluginId: 'p1',
        chapters: [
          { id: 1, name: 'Ch 1', isDownloaded: false },
          { id: 2, name: 'Ch 2', isDownloaded: false },
          { id: 3, name: 'Ch 3', isDownloaded: false }
        ]
      },
      {
        id: 2,
        name: 'Novel Two',
        pluginId: 'p1',
        chapters: [{ id: 4, name: 'Ch 1', isDownloaded: false }]
      }
    ],
    {
      chapterConcurrency: 10,
      interChapterDelayMs: 5,
      downloadChapter: async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 15));
        active -= 1;
      },
      onQueueProgress: (snap) => snapshots.push(snap)
    }
  );

  assert.ok(maxActive <= 2, `Expected maxActive <= 2, got ${maxActive}`);
  assert.equal(res.downloadedChapters, 4);
  const last = snapshots[snapshots.length - 1];
  assert.equal(last.overallPercent, 100);
  assert.equal(last.totalChaptersInQueue, 4);
  assert.equal(last.completedChaptersInQueue, 4);
  assert.match(last.summaryLabel, /^Queue 100% \(4\/4 ch/);
});
