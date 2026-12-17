import type { CloudflareChallengeEvent } from './cloudflareDetector.js';
import {
  runBatchEpubExport,
  type BatchEpubExportOptions,
  type BatchEpubExportResult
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
  wifiOnly: true
};

export interface BatchDownloadProgress {
  novelIndex: number;
  novelTotal: number;
  novelTitle: string;
  chaptersDownloaded: number;
  chaptersRemaining: number;
}

export interface BatchDownloadResult {
  completedNovelIds: number[];
  skippedChapters: number;
  downloadedChapters: number;
  cloudflareFlagged: Array<{
    novelId: number;
    name: string;
    challenge: CloudflareChallengeEvent;
    actionLabel: 'Open WebView to Verify';
  }>;
  failedNovels: Array<{ novelId: number; name: string; error: string }>;
  epubExportResult?: BatchEpubExportResult;
}

export interface BatchDownloadOptions {
  downloadChapter: (novel: QueuedNovel, chapter: QueuedChapter) => Promise<void>;
  detectChallenge?: (err: unknown, novel: QueuedNovel) => CloudflareChallengeEvent | null;
  onProgress?: (progress: BatchDownloadProgress) => void;
  autoExportEpubAfterDownload?: BatchEpubExportOptions;
  isCancelled?: () => boolean;
}

export async function runBatchDownloadQueue(
  items: QueuedNovel[],
  options: BatchDownloadOptions
): Promise<BatchDownloadResult> {
  const completedNovelIds: number[] = [];
  let skippedChapters = 0;
  let downloadedChapters = 0;
  const cloudflareFlagged: BatchDownloadResult['cloudflareFlagged'] = [];
  const failedNovels: BatchDownloadResult['failedNovels'] = [];

  for (let ni = 0; ni < items.length; ni++) {
    if (options.isCancelled?.()) break;
    const novel = items[ni];
    let novelFailed = false;
    let novelDownloaded = 0;

    for (let ci = 0; ci < novel.chapters.length; ci++) {
      if (options.isCancelled?.()) break;
      const ch = novel.chapters[ci];
      if (ch.isDownloaded) {
        skippedChapters += 1;
        continue;
      }

      try {
        await options.downloadChapter(novel, ch);
        downloadedChapters += 1;
        novelDownloaded += 1;
        options.onProgress?.({
          novelIndex: ni + 1,
          novelTotal: items.length,
          novelTitle: novel.name,
          chaptersDownloaded: novelDownloaded,
          chaptersRemaining: novel.chapters.length - ci - 1
        });
      } catch (err) {
        const cf = options.detectChallenge?.(err, novel) ?? null;
        if (cf) {
          cloudflareFlagged.push({
            novelId: novel.id,
            name: novel.name,
            challenge: cf,
            actionLabel: 'Open WebView to Verify'
          });
        } else {
          failedNovels.push({
            novelId: novel.id,
            name: novel.name,
            error: err instanceof Error ? err.message : String(err)
          });
        }
        novelFailed = true;
        break;
      }
    }

    if (!novelFailed && !options.isCancelled?.()) {
      completedNovelIds.push(novel.id);
    }
  }

  let epubExportResult: BatchEpubExportResult | undefined;
  if (
    options.autoExportEpubAfterDownload &&
    completedNovelIds.length > 0 &&
    !options.isCancelled?.()
  ) {
    const exportNovels = items.filter((n) => completedNovelIds.includes(n.id));
    epubExportResult = await runBatchEpubExport(
      exportNovels,
      options.autoExportEpubAfterDownload
    );
  }

  return {
    completedNovelIds,
    skippedChapters,
    downloadedChapters,
    cloudflareFlagged,
    failedNovels,
    epubExportResult
  };
}

export class BatchDownloadQueue {
  private cancelled = false;

  public cancel(): void {
    this.cancelled = true;
  }

  public async run(items: QueuedNovel[], options: BatchDownloadOptions): Promise<BatchDownloadResult> {
    this.cancelled = false;
    return runBatchDownloadQueue(items, {
      ...options,
      isCancelled: () => this.cancelled
    });
  }
}
