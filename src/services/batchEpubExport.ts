export interface BatchEpubNovel {
  id: number;
  name: string;
  pluginId: string;
}

export interface BatchEpubProgress {
  currentIndex: number;
  total: number;
  novelTitle: string;
  status: 'checking' | 'exporting' | 'skipped' | 'succeeded' | 'failed';
}

export interface BatchEpubExportResult {
  succeeded: string[];
  skipped: string[];
  failed: Array<{ title: string; error: string }>;
}

export interface BatchEpubExportOptions {
  safDirectoryUri: string;
  skipExisting?: boolean;
  existsInSaf: (safDirectoryUri: string, novel: BatchEpubNovel) => Promise<boolean>;
  exportSingleEpub: (safDirectoryUri: string, novel: BatchEpubNovel) => Promise<void>;
  onProgress?: (progress: BatchEpubProgress) => void;
}

export async function runBatchEpubExport(
  items: BatchEpubNovel[],
  options: BatchEpubExportOptions
): Promise<BatchEpubExportResult> {
  const succeeded: string[] = [];
  const skipped: string[] = [];
  const failed: Array<{ title: string; error: string }> = [];
  const skipExisting = options.skipExisting ?? true;

  for (let i = 0; i < items.length; i++) {
    const novel = items[i];
    options.onProgress?.({
      currentIndex: i + 1,
      total: items.length,
      novelTitle: novel.name,
      status: 'checking'
    });
    try {
      if (skipExisting && (await options.existsInSaf(options.safDirectoryUri, novel))) {
        skipped.push(novel.name);
        options.onProgress?.({
          currentIndex: i + 1,
          total: items.length,
          novelTitle: novel.name,
          status: 'skipped'
        });
        continue;
      }
      options.onProgress?.({
        currentIndex: i + 1,
        total: items.length,
        novelTitle: novel.name,
        status: 'exporting'
      });
      await options.exportSingleEpub(options.safDirectoryUri, novel);
      succeeded.push(novel.name);
      options.onProgress?.({
        currentIndex: i + 1,
        total: items.length,
        novelTitle: novel.name,
        status: 'succeeded'
      });
    } catch (err) {
      failed.push({
        title: novel.name,
        error: err instanceof Error ? err.message : String(err)
      });
      options.onProgress?.({
        currentIndex: i + 1,
        total: items.length,
        novelTitle: novel.name,
        status: 'failed'
      });
    }
  }

  return { succeeded, skipped, failed };
}
