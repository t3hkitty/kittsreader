import type { CloudflareChallengeEvent } from './cloudflareDetector.js';
import {
  compileBrowseMatcher,
  flattenNovelSearchHaystack,
} from './browseQueryParser';

export type BrowseNovelStatus = 'Ongoing' | 'Completed' | 'Unknown';
export type BrowseSortMode = 'Latest' | 'Popular' | 'A–Z' | 'Source';

export interface MultiExtensionNovelItem {
  id: string;
  name: string;
  path: string;
  pluginId: string;
  sourceName: string;
  genres?: string[];
  tags?: string[];
  categories?: string[];
  keywords?: string[];
  summary?: string;
  description?: string;
  status?: BrowseNovelStatus;
  popularity?: number;
  updatedAtMs?: number;
}

export interface MultiExtensionFilter {
  query?: string;
  genres?: string[];
  includeTags?: string[];
  excludeTags?: string[];
  status?: BrowseNovelStatus;
  sort?: BrowseSortMode;
}

export interface InstalledBrowsePlugin {
  id: string;
  name: string;
  fetchNovels: (
    filter: MultiExtensionFilter,
  ) => Promise<MultiExtensionNovelItem[]>;
}

export interface MultiExtensionBrowseResult {
  items: (MultiExtensionNovelItem & { sourceBadge: string })[];
  failedPlugins: { pluginId: string; error: string }[];
  cloudflareChallenges: CloudflareChallengeEvent[];
}

export function normalizeBrowseFilter(
  filter: MultiExtensionFilter = {},
): MultiExtensionFilter {
  return {
    query: filter.query?.trim() || undefined,
    genres: (filter.genres ?? []).map(g => g.trim()).filter(Boolean),
    includeTags: (filter.includeTags ?? []).map(t => t.trim()).filter(Boolean),
    excludeTags: (filter.excludeTags ?? []).map(t => t.trim()).filter(Boolean),
    status: filter.status,
    sort: filter.sort ?? 'Latest',
  };
}

export function applyClientSideBrowseFilters(
  rawItems: MultiExtensionNovelItem[],
  filter: MultiExtensionFilter = {},
): MultiExtensionNovelItem[] {
  const norm = normalizeBrowseFilter(filter);
  const matcher = compileBrowseMatcher({
    query: norm.query,
    anyOfTerms: norm.genres,
    includeChips: norm.includeTags,
    excludeChips: norm.excludeTags,
  });

  const filtered = rawItems.filter(item => {
    if (norm.status && (item.status ?? 'Unknown') !== norm.status) return false;
    const haystack = flattenNovelSearchHaystack(item);
    return matcher.matches(haystack);
  });

  const sort = norm.sort ?? 'Latest';
  return [...filtered].sort((a, b) => {
    if (sort === 'A–Z') return a.name.localeCompare(b.name);
    if (sort === 'Source') {
      return (
        a.sourceName.localeCompare(b.sourceName) || a.name.localeCompare(b.name)
      );
    }
    if (sort === 'Popular') return (b.popularity ?? 0) - (a.popularity ?? 0);
    return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
  });
}

export async function browseAllInstalled(
  plugins: InstalledBrowsePlugin[],
  filter: MultiExtensionFilter = {},
  options: {
    concurrency?: number;
    timeoutMs?: number;
    detectChallenge?: (
      err: unknown,
      plugin: InstalledBrowsePlugin,
    ) => CloudflareChallengeEvent | null;
  } = {},
): Promise<MultiExtensionBrowseResult> {
  const concurrency = Math.max(1, options.concurrency ?? 3);
  const timeoutMs = Math.max(50, options.timeoutMs ?? 12_000);
  const norm = normalizeBrowseFilter(filter);

  const rawItems: MultiExtensionNovelItem[] = [];
  const failedPlugins: { pluginId: string; error: string }[] = [];
  const cloudflareChallenges: CloudflareChallengeEvent[] = [];

  for (let i = 0; i < plugins.length; i += concurrency) {
    const batch = plugins.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async plugin => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const res = await Promise.race([
            plugin.fetchNovels(norm),
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () =>
                  reject(
                    new Error(
                      `Plugin "${plugin.id}" timed out after ${timeoutMs}ms`,
                    ),
                  ),
                timeoutMs,
              );
            }),
          ]);
          rawItems.push(...res);
        } catch (err) {
          const cf = options.detectChallenge?.(err, plugin) ?? null;
          if (cf) {
            cloudflareChallenges.push(cf);
          } else {
            failedPlugins.push({
              pluginId: plugin.id,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        } finally {
          if (timer !== undefined) clearTimeout(timer);
        }
      }),
    );
  }

  const sorted = applyClientSideBrowseFilters(rawItems, norm);
  return {
    items: sorted.map(item => ({ ...item, sourceBadge: item.sourceName })),
    failedPlugins,
    cloudflareChallenges,
  };
}
