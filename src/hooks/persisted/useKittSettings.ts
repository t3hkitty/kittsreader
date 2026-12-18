import { useCallback, useState } from 'react';
import { Linking, Share } from 'react-native';
import { getMMKVObject, setMMKVObject } from '@utils/mmkv/mmkv';

export type ExternalReaderId =
  | 'chooser'
  | 'librera'
  | 'koreader'
  | 'moonreader'
  | 'readera'
  | 'pocketbook';

export interface ExternalReaderOption {
  id: ExternalReaderId;
  label: string;
  packageName: string;
}

export const EXTERNAL_READER_OPTIONS: ExternalReaderOption[] = [
  {
    id: 'chooser',
    label: 'Choose Any (App Picker / Share Sheet)',
    packageName: '',
  },
  {
    id: 'librera',
    label: 'Librera Reader',
    packageName: 'com.foobnix.pro.pdf.reader',
  },
  {
    id: 'koreader',
    label: 'KOReader',
    packageName: 'org.koreader.launcher',
  },
  {
    id: 'moonreader',
    label: 'Moon+ Reader',
    packageName: 'com.flyersoft.moonreaderp',
  },
  {
    id: 'readera',
    label: 'ReadEra',
    packageName: 'org.readera',
  },
  {
    id: 'pocketbook',
    label: 'PocketBook Reader',
    packageName: 'com.obreey.reader',
  },
];

export type SecondarySortOption =
  | 'none'
  | 'alphabetical'
  | 'unread'
  | 'dateAdded';

export interface RecentlyFailedPluginEntry {
  failedAt: number;
  reason?: string;
  count: number;
}

export interface KittSettings {
  epubDirectoryUri: string;
  autoExportEpubOnDownload: boolean;
  externalReaderId: ExternalReaderId;
  preferredGenresTags: string[];
  rejectedGenresTags: string[];
  recentFilterKeywords: string[];
  libraryCardViewEnabled: boolean;
  secondarySort: SecondarySortOption;
  epubCompletedNovelIds: number[];
  recentlyFailedPlugins: Record<string, RecentlyFailedPluginEntry>;
}

const KITT_SETTINGS_KEY = 'KITT_READER_SETTINGS';

const DEFAULT_KITT_SETTINGS: KittSettings = {
  epubDirectoryUri: '',
  autoExportEpubOnDownload: false,
  externalReaderId: 'chooser',
  preferredGenresTags: [],
  rejectedGenresTags: [],
  recentFilterKeywords: [],
  libraryCardViewEnabled: false,
  secondarySort: 'none',
  epubCompletedNovelIds: [],
  recentlyFailedPlugins: {},
};

export function getKittSettings(): KittSettings {
  return {
    ...DEFAULT_KITT_SETTINGS,
    ...(getMMKVObject<Partial<KittSettings>>(KITT_SETTINGS_KEY) ?? {}),
  };
}

export function addRecentFilterKeyword(keyword: string): string[] {
  const trimmed = keyword.trim();
  if (!trimmed) return getKittSettings().recentFilterKeywords;
  const current = getKittSettings();
  const next = [
    trimmed,
    ...current.recentFilterKeywords.filter(
      k => k.toLowerCase() !== trimmed.toLowerCase(),
    ),
  ].slice(0, 12);
  setMMKVObject(KITT_SETTINGS_KEY, { ...current, recentFilterKeywords: next });
  return next;
}

export function markNovelsEpubCompleted(novelIds: number[]): number[] {
  const current = getKittSettings();
  const merged = Array.from(
    new Set([...current.epubCompletedNovelIds, ...novelIds]),
  );
  setMMKVObject(KITT_SETTINGS_KEY, {
    ...current,
    epubCompletedNovelIds: merged,
  });
  return merged;
}

export function isNovelEpubCompleted(novelId: number): boolean {
  return getKittSettings().epubCompletedNovelIds.includes(novelId);
}

export function recordPluginFailure(pluginId: string, reason?: string): void {
  if (!pluginId) return;
  const current = getKittSettings();
  const prev = current.recentlyFailedPlugins[pluginId];
  const next: Record<string, RecentlyFailedPluginEntry> = {
    ...current.recentlyFailedPlugins,
    [pluginId]: {
      failedAt: Date.now(),
      reason: reason?.slice(0, 140) || prev?.reason,
      count: (prev?.count ?? 0) + 1,
    },
  };
  setMMKVObject(KITT_SETTINGS_KEY, {
    ...current,
    recentlyFailedPlugins: next,
  });
}

export function clearPluginFailure(pluginId: string): void {
  if (!pluginId) return;
  const current = getKittSettings();
  if (!current.recentlyFailedPlugins[pluginId]) return;
  const next = { ...current.recentlyFailedPlugins };
  delete next[pluginId];
  setMMKVObject(KITT_SETTINGS_KEY, {
    ...current,
    recentlyFailedPlugins: next,
  });
}

export function clearAllPluginFailures(): void {
  const current = getKittSettings();
  setMMKVObject(KITT_SETTINGS_KEY, {
    ...current,
    recentlyFailedPlugins: {},
  });
}

export function useKittSettings() {
  const [settings, setSettings] = useState<KittSettings>(getKittSettings);

  const updateKittSettings = useCallback((patch: Partial<KittSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      setMMKVObject(KITT_SETTINGS_KEY, next);
      return next;
    });
  }, []);

  return {
    ...settings,
    updateKittSettings,
  };
}

export async function openEpubExternally(
  uri: string,
  readerId: ExternalReaderId = 'chooser',
): Promise<void> {
  if (readerId === 'chooser') {
    await Share.share({ url: uri, message: uri });
    return;
  }

  try {
    const canOpen = await Linking.canOpenURL(uri);
    if (canOpen) {
      await Linking.openURL(uri);
      return;
    }
  } catch {
    // Fall back to system share sheet / app chooser
  }

  await Share.share({ url: uri, message: uri });
}
