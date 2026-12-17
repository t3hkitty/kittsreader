import type { CloudflareChallengeEvent } from './cloudflareDetector.js';
import {
  runBatchEpubExport,
  type BatchEpubExportOptions,
  type BatchEpubExportResult,
} from './batchEpubExport.js';

export interface QueuedChapter {
  id: number;
  name: string;
  isDownloaded: boolean;
}

export interface QueuedNovel {
  id: number;
  name: string;
  pluginId: string;
  chapters: QueuedChapter[];
}

export interface AutoDownloadOnHeartConfig {
  enabled: boolean;
  scope: 'all' | 'unread';
  wifiOnly: boolean;
}

export const DEFAULT_AUTO_DOWNLOAD_ON_HEART: AutoDownloadOnHeartConfig = {
  enabled: false,
  scope: 'unread',
  wifiOnly: true,
};

export interface BatchDownloadProgress {
  novelIndex: number;
  novelTotal: number;
  novelTitle: string;
  chaptersDownloaded: number;
  chaptersRemaining: number;
}

export interface QueueProgressSnapshot {
  overallPercent: number;
  totalNovels: number;
  completedNovels: number;
  currentNovelIndex: number;
  currentNovelTitle: string;
  totalChaptersInQueue: number;
  completedChaptersInQueue: number;
  remainingChaptersInQueue: number;
  currentNovelDownloaded: number;
  currentNovelTotal: number;
  summaryLabel: string;
}

export interface BatchDownloadResult {
  completedNovelIds: number[];
  skippedChapters: number;
  downloadedChapters: number;
  cloudflareFlagged: {
    novelId: number;
    name: string;
    challenge: CloudflareChallengeEvent;
    actionLabel: 'Open WebView to Verify';
  }[];
  failedNovels: { novelId: number; name: string; error: string }[];
  epubExportResult?: BatchEpubExportResult;
}

export interface BatchDownloadOptions {
  downloadChapter: (
    novel: QueuedNovel,
    chapter: QueuedChapter,
  ) => Promise<void>;
  detectChallenge?: (
    err: unknown,
    novel: QueuedNovel,
  ) => CloudflareChallengeEvent | null;
  onProgress?: (progress: BatchDownloadProgress) => void;
  onQueueProgress?: (snapshot: QueueProgressSnapshot) => void;
  autoExportEpubAfterDownload?: BatchEpubExportOptions;
  chapterConcurrency?: number;
  interChapterDelayMs?: number;
  isCancelled?: () => boolean;
  waitIfPaused?: () => Promise<void>;
}

const delay = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms));

export async function runBatchDownloadQueue(
  items: QueuedNovel[],
  options: BatchDownloadOptions,
): Promise<BatchDownloadResult> {
  const completedNovelIds: number[] = [];
  let skippedChapters = 0;
  let downloadedChapters = 0;
  const cloudflareFlagged: BatchDownloadResult['cloudflareFlagged'] = [];
  const failedNovels: BatchDownloadResult['failedNovels'] = [];

  // Hard-cap chapter concurrency at 2 so large queues never overrun memory or trigger FC
  const concurrency = Math.min(2, Math.max(1, options.chapterConcurrency ?? 1));
  const interChapterDelayMs = Math.max(0, options.interChapterDelayMs ?? 0);

  const totalChaptersInQueue = items.reduce(
    (sum, n) => sum + n.chapters.length,
    0,
  );
  let completedChaptersInQueue = 0;

  const emitQueueSnapshot = (
    ni: number,
    novel: QueuedNovel,
    novelDownloaded: number,
  ): void => {
    if (!options.onQueueProgress) return;
    const overallPercent =
      totalChaptersInQueue > 0
        ? Math.min(
            100,
            Math.round((completedChaptersInQueue / totalChaptersInQueue) * 100),
          )
        : 100;
    const remainingChaptersInQueue = Math.max(
      0,
      totalChaptersInQueue - completedChaptersInQueue,
    );
    options.onQueueProgress({
      overallPercent,
      totalNovels: items.length,
      completedNovels: completedNovelIds.length,
      currentNovelIndex: ni + 1,
      currentNovelTitle: novel.name,
      totalChaptersInQueue,
      completedChaptersInQueue,
      remainingChaptersInQueue,
      currentNovelDownloaded: novelDownloaded,
      currentNovelTotal: novel.chapters.length,
      summaryLabel: `Queue ${overallPercent}% (${completedChaptersInQueue}/${totalChaptersInQueue} ch • Novel ${ni + 1}/${items.length}: ${novel.name})`,
    });
  };

  for (let ni = 0; ni < items.length; ni++) {
    if (options.isCancelled?.()) break;
    if (options.waitIfPaused) await options.waitIfPaused();

    const novel = items[ni];
    let novelFailed = false;
    let novelDownloaded = 0;

    const pendingChapters: QueuedChapter[] = [];
    for (const ch of novel.chapters) {
      if (ch.isDownloaded) {
        skippedChapters += 1;
        completedChaptersInQueue += 1;
        emitQueueSnapshot(ni, novel, novelDownloaded);
      } else {
        pendingChapters.push(ch);
      }
    }

    for (let i = 0; i < pendingChapters.length; i += concurrency) {
      if (options.isCancelled?.() || novelFailed) break;
      if (options.waitIfPaused) await options.waitIfPaused();

      const batch = pendingChapters.slice(i, i + concurrency);
      const settled = await Promise.allSettled(
        batch.map(async ch => {
          await options.downloadChapter(novel, ch);
          return ch;
        }),
      );

      for (const res of settled) {
        if (res.status === 'fulfilled') {
          downloadedChapters += 1;
          novelDownloaded += 1;
          completedChaptersInQueue += 1;
          options.onProgress?.({
            novelIndex: ni + 1,
            novelTotal: items.length,
            novelTitle: novel.name,
            chaptersDownloaded: novelDownloaded,
            chaptersRemaining: Math.max(
              0,
              pendingChapters.length - novelDownloaded,
            ),
          });
          emitQueueSnapshot(ni, novel, novelDownloaded);
        } else if (!novelFailed) {
          const cf = options.detectChallenge?.(res.reason, novel) ?? null;
          if (cf) {
            cloudflareFlagged.push({
              novelId: novel.id,
              name: novel.name,
              challenge: cf,
              actionLabel: 'Open WebView to Verify',
            });
          } else {
            failedNovels.push({
              novelId: novel.id,
              name: novel.name,
              error:
                res.reason instanceof Error
                  ? res.reason.message
                  : String(res.reason),
            });
          }
          novelFailed = true;
        }
      }

      if (
        interChapterDelayMs > 0 &&
        i + concurrency < pendingChapters.length &&
        !novelFailed
      ) {
        await delay(interChapterDelayMs);
      }
    }

    if (!novelFailed && !options.isCancelled?.()) {
      completedNovelIds.push(novel.id);
      emitQueueSnapshot(ni, novel, novelDownloaded);
    }
  }

  let epubExportResult: BatchEpubExportResult | undefined;
  if (
    options.autoExportEpubAfterDownload &&
    completedNovelIds.length > 0 &&
    !options.isCancelled?.()
  ) {
    const exportNovels = items.filter(n => completedNovelIds.includes(n.id));
    epubExportResult = await runBatchEpubExport(
      exportNovels,
      options.autoExportEpubAfterDownload,
    );
  }

  return {
    completedNovelIds,
    skippedChapters,
    downloadedChapters,
    cloudflareFlagged,
    failedNovels,
    epubExportResult,
  };
}

export class BatchDownloadQueue {
  private cancelled = false;
  private paused = false;
  private resumeResolver: (() => void) | null = null;

  public pause(): void {
    this.paused = true;
  }

  public resume(): void {
    this.paused = false;
    if (this.resumeResolver) {
      this.resumeResolver();
      this.resumeResolver = null;
    }
  }

  public cancel(): void {
    this.cancelled = true;
    this.resume();
  }

  private async waitIfPaused(): Promise<void> {
    if (!this.paused || this.cancelled) return;
    await new Promise<void>(resolve => {
      this.resumeResolver = resolve;
    });
  }

  public async run(
    items: QueuedNovel[],
    options: BatchDownloadOptions,
  ): Promise<BatchDownloadResult> {
    this.cancelled = false;
    this.paused = false;
    return runBatchDownloadQueue(items, {
      ...options,
      isCancelled: () => this.cancelled,
      waitIfPaused: () => this.waitIfPaused(),
    });
  }
}
