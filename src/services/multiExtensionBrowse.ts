import {
  compileBrowseMatcher,
  flattenNovelSearchHaystack,
} from './browseQueryParser';

export type BrowseNovelStatus = 'Ongoing' | 'Completed' | 'Unknown';
export type BrowseSortMode = 'Latest' | 'Popular' | 'A-Z' | 'Source';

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
}

export async function browseAllInstalled(
  plugins: InstalledBrowsePlugin[],
  filter: MultiExtensionFilter = {},
  options: { concurrency?: number; timeoutMs?: number } = {},
): Promise<MultiExtensionBrowseResult> {
  const concurrency = Math.max(1, options.concurrency ?? 3);
  const timeoutMs = Math.max(50, options.timeoutMs ?? 12_000);

  const rawItems: MultiExtensionNovelItem[] = [];
  const failedPlugins: { pluginId: string; error: string }[] = [];

  for (let i = 0; i < plugins.length; i += concurrency) {
    const batch = plugins.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async plugin => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const res = await Promise.race([
            plugin.fetchNovels(filter),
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
          failedPlugins.push({
            pluginId: plugin.id,
            error: err instanceof Error ? err.message : String(err),
          });
        } finally {
          if (timer !== undefined) clearTimeout(timer);
        }
      }),
    );
  }

  // Unified flattened-field client-side filtering (title, genres, tags, categories, keywords, summary, description)
  const matcher = compileBrowseMatcher({
    query: filter.query,
    anyOfTerms: filter.genres,
    includeChips: filter.includeTags,
    excludeChips: filter.excludeTags,
  });

  const filtered = rawItems.filter(item => {
    if (filter.status && (item.status ?? 'Unknown') !== filter.status)
      {return false;}
    const haystack = flattenNovelSearchHaystack(item);
    return matcher.matches(haystack);
  });

  const sort = filter.sort ?? 'Latest';
  filtered.sort((a, b) => {
    if (sort === 'A-Z') return a.name.localeCompare(b.name);
    if (sort === 'Source')
      {return (
        a.sourceName.localeCompare(b.sourceName) || a.name.localeCompare(b.name)
      );}
    if (sort === 'Popular') return (b.popularity ?? 0) - (a.popularity ?? 0);
    return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
  });

  return {
    items: filtered.map(item => ({ ...item, sourceBadge: item.sourceName })),
    failedPlugins,
  };
}
