import { useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  FlatList,
  Text,
  FlatListProps,
  Pressable,
  Image,
  ActivityIndicator,
} from 'react-native';

import MigrationSourceItem from './MigrationSourceItem';

import { useFilteredInstalledPlugins, useTheme } from '@hooks/persisted';
import {
  clearPluginFailure,
  useKittSettings,
} from '@hooks/persisted/useKittSettings';
import { useLibraryNovels } from '@screens/library/hooks/useLibrary';
import { Appbar } from '@components';
import { MigrationScreenProps } from '@navigators/types';
import { PluginItem } from '@plugins/types';
import { getPlugin } from '@plugins/pluginManager';
import { migrateNovel } from '@services/migrate/migrateNovel';
import { getString } from '@i18n/translations';
import { showToast } from '@utils/showToast';

type MigrationTab = 'all' | 'failed';

const normalizeTitle = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const scoreTitleMatch = (query: string, candidate: string): number => {
  const a = normalizeTitle(query);
  const b = normalizeTitle(candidate);
  if (!a || !b) return 0;
  if (a === b) return 100;
  if (b.includes(a) || a.includes(b)) return 80;
  const aWords = new Set(a.split(' '));
  const bWords = b.split(' ');
  const overlap = bWords.filter(w => aWords.has(w)).length;
  return overlap > 0
    ? Math.round((overlap / Math.max(aWords.size, bWords.length)) * 70)
    : 0;
};

const Migration = ({ navigation }: MigrationScreenProps) => {
  const theme = useTheme();
  const [activeTab, setActiveTab] = useState<MigrationTab>('all');
  const [migratingPluginId, setMigratingPluginId] = useState<string | null>(
    null,
  );

  const { library } = useLibraryNovels();
  const filteredInstalledPlugins = useFilteredInstalledPlugins();
  const { recentlyFailedPlugins, epubCompletedNovelIds, updateKittSettings } =
    useKittSettings();

  const novelsPerSource = (pluginId: string) =>
    library.filter(novel => novel.pluginId === pluginId).length;

  const nonEpubNovelsForSource = (pluginId: string) =>
    library.filter(
      novel =>
        novel.pluginId === pluginId &&
        !epubCompletedNovelIds.includes(novel.id),
    );

  const plugins = filteredInstalledPlugins.filter(
    plugin => library.find(novel => novel.pluginId === plugin.id) !== undefined,
  );

  const failedSources = useMemo(() => {
    const entries = Object.entries(recentlyFailedPlugins).sort(
      (a, b) => b[1].failedAt - a[1].failedAt,
    );
    return entries.map(([pluginId, info]) => {
      const installed = filteredInstalledPlugins.find(p => p.id === pluginId);
      const plugin: PluginItem = installed ?? {
        id: pluginId,
        name: pluginId,
        site: '',
        lang: 'English',
        version: '0.0.0',
        url: '',
        iconUrl: '',
      };
      return { plugin, info };
    });
  }, [recentlyFailedPlugins, filteredInstalledPlugins]);

  const handleDismissFailed = (pluginId: string) => {
    clearPluginFailure(pluginId);
    const next = { ...recentlyFailedPlugins };
    delete next[pluginId];
    updateKittSettings({ recentlyFailedPlugins: next });
  };

  const handleFuzzyAutoMigrate = async (failedPlugin: PluginItem) => {
    const targets = nonEpubNovelsForSource(failedPlugin.id);
    if (targets.length === 0) {
      showToast('No non-EPUB library novels to migrate for this source.');
      return;
    }

    const healthyPlugins = filteredInstalledPlugins.filter(
      p => p.id !== failedPlugin.id && !recentlyFailedPlugins[p.id],
    );
    if (healthyPlugins.length === 0) {
      showToast('No healthy installed plugins available to migrate to.');
      return;
    }

    setMigratingPluginId(failedPlugin.id);
    let migratedCount = 0;

    try {
      for (const novel of targets) {
        let bestMatch: {
          pluginId: string;
          path: string;
          score: number;
        } | null = null;

        for (const candidatePlugin of healthyPlugins.slice(0, 6)) {
          try {
            const loaded = getPlugin(candidatePlugin.id);
            if (!loaded) continue;
            const results = await loaded.searchNovels(novel.name, 1);
            for (const res of results ?? []) {
              const score = scoreTitleMatch(novel.name, res.name);
              if (score >= 55 && (!bestMatch || score > bestMatch.score)) {
                bestMatch = {
                  pluginId: candidatePlugin.id,
                  path: res.path,
                  score,
                };
              }
            }
            if (bestMatch && bestMatch.score >= 95) break;
          } catch {
            // Skip failing candidate plugin
          }
        }

        if (bestMatch) {
          try {
            await migrateNovel(
              {
                pluginId: bestMatch.pluginId,
                fromNovel: novel,
                toNovelPath: bestMatch.path,
              },
              () => {},
              () => {},
            );
            migratedCount += 1;
          } catch {
            // Continue migrating remaining novels
          }
        }
      }

      showToast(
        `Fuzzy auto-migrated ${migratedCount}/${targets.length} novels from ${failedPlugin.name}.`,
      );
      if (migratedCount > 0) {
        handleDismissFailed(failedPlugin.id);
      }
    } finally {
      setMigratingPluginId(null);
    }
  };

  const renderItem: FlatListProps<PluginItem>['renderItem'] = ({ item }) => (
    <MigrationSourceItem
      item={item}
      theme={theme}
      noOfNovels={novelsPerSource(item.id)}
      onPress={() => navigation.navigate('SourceNovels', { pluginId: item.id })}
    />
  );

  const ListHeaderComponent = (
    <Text style={[{ color: theme.onSurfaceVariant }, styles.listHeader]}>
      {getString('browseScreen.migration.selectSourceDesc')}
    </Text>
  );

  return (
    <View style={styles.container}>
      <Appbar
        title={getString('browseScreen.migration.selectSource')}
        handleGoBack={navigation.goBack}
        theme={theme}
      />

      <View
        style={[
          styles.tabBar,
          { borderBottomColor: theme.outlineVariant ?? theme.outline },
        ]}
      >
        <Pressable
          style={[
            styles.tabButton,
            activeTab === 'all' && {
              borderBottomColor: theme.primary,
              borderBottomWidth: 2,
            },
          ]}
          onPress={() => setActiveTab('all')}
        >
          <Text
            style={[
              styles.tabText,
              {
                color:
                  activeTab === 'all' ? theme.primary : theme.onSurfaceVariant,
              },
            ]}
          >
            All Sources ({plugins.length})
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.tabButton,
            activeTab === 'failed' && {
              borderBottomColor: theme.primary,
              borderBottomWidth: 2,
            },
          ]}
          onPress={() => setActiveTab('failed')}
        >
          <Text
            style={[
              styles.tabText,
              {
                color:
                  activeTab === 'failed'
                    ? theme.primary
                    : theme.onSurfaceVariant,
              },
            ]}
          >
            ❌ Recently Failed ({failedSources.length})
          </Text>
        </Pressable>
      </View>

      {activeTab === 'all' ? (
        <FlatList
          data={plugins}
          contentContainerStyle={styles.paddingBottom}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          ListHeaderComponent={ListHeaderComponent}
        />
      ) : (
        <FlatList
          data={failedSources}
          contentContainerStyle={styles.paddingBottom}
          keyExtractor={item => item.plugin.id}
          ListHeaderComponent={
            <Text
              style={[{ color: theme.onSurfaceVariant }, styles.listHeader]}
            >
              Sources that recently failed downloads or sync. Fuzzy Auto-Migrate
              skips novels already marked EPUB-completed.
            </Text>
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.onSurfaceVariant }]}>
              No recently failed sources recorded.
            </Text>
          }
          renderItem={({ item: { plugin, info } }) => {
            const migratableCount = nonEpubNovelsForSource(plugin.id).length;
            const isMigrating = migratingPluginId === plugin.id;
            return (
              <View
                style={[
                  styles.failedCard,
                  {
                    backgroundColor: theme.surfaceContainerLow ?? theme.surface,
                    borderColor: theme.outlineVariant ?? theme.outline,
                  },
                ]}
              >
                <View style={styles.failedHeader}>
                  {plugin.iconUrl ? (
                    <Image
                      source={{ uri: plugin.iconUrl }}
                      style={styles.failedIcon}
                    />
                  ) : null}
                  <View style={styles.failedMeta}>
                    <Text
                      style={[styles.failedTitle, { color: theme.onSurface }]}
                    >
                      ❌ {plugin.name}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.failedReason,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      {info.reason || 'Download/sync failure'} ·{' '}
                      {migratableCount} non-EPUB novel(s)
                    </Text>
                  </View>
                </View>

                <View style={styles.failedActions}>
                  <Pressable
                    style={[
                      styles.actionBtn,
                      { backgroundColor: theme.primary },
                    ]}
                    disabled={isMigrating}
                    onPress={() => handleFuzzyAutoMigrate(plugin)}
                  >
                    {isMigrating ? (
                      <ActivityIndicator size="small" color={theme.onPrimary} />
                    ) : (
                      <Text
                        style={[
                          styles.actionBtnText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        Fuzzy Auto-Migrate
                      </Text>
                    )}
                  </Pressable>

                  {plugin.site ? (
                    <Pressable
                      style={[
                        styles.actionBtnOutline,
                        { borderColor: theme.outline },
                      ]}
                      onPress={() =>
                        navigation.navigate('WebviewScreen', {
                          name: plugin.name,
                          url: plugin.site,
                          pluginId: plugin.id,
                        })
                      }
                    >
                      <Text
                        style={[
                          styles.actionBtnText,
                          { color: theme.onSurface },
                        ]}
                      >
                        WebView
                      </Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    style={[
                      styles.actionBtnOutline,
                      { borderColor: theme.outline },
                    ]}
                    onPress={() => handleDismissFailed(plugin.id)}
                  >
                    <Text
                      style={[
                        styles.actionBtnText,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      Dismiss
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
};

export default Migration;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  paddingBottom: { paddingBottom: 48 },
  listHeader: {
    padding: 20,
    paddingBottom: 10,
    textTransform: 'uppercase',
    fontSize: 12,
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptyText: {
    textAlign: 'center',
    padding: 32,
    fontSize: 14,
  },
  failedCard: {
    marginHorizontal: 16,
    marginVertical: 6,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  failedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  failedIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    marginRight: 10,
  },
  failedMeta: {
    flex: 1,
  },
  failedTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  failedReason: {
    fontSize: 12,
    marginTop: 2,
  },
  failedActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  actionBtnOutline: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
