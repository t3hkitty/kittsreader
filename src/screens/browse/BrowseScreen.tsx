import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  addRecentFilterKeyword,
  useKittSettings,
} from '@hooks/persisted/useKittSettings';
import { TabView, type TabBarProps } from 'react-native-tab-view';
import {
  browseAllInstalled,
  type MultiExtensionBrowseResult,
  type MultiExtensionNovelItem,
} from '@services/multiExtensionBrowse';
import {
  compileBrowseMatcher,
  flattenNovelSearchHaystack,
  matchesBrowseTerm,
} from '@services/browseQueryParser';
import { useMMKVObject } from 'react-native-mmkv';
import { INSTALLED_PLUGINS_KEY } from '@plugins/pluginManager';
import type { PluginItem } from '@plugins/types';

import { useSearch } from '@hooks';
import { useAppSettings, useTheme } from '@hooks/persisted';
import { getString } from '@i18n/translations';
import { runWhenIdle } from '@utils/runWhenIdle';

import { SafeAreaView, SearchbarV2, TopTabBar } from '@components';
import { BrowseScreenProps } from '@navigators/types';
import { PluginsTab } from './components/PluginsTab';
import { SourcesTab } from './components/SourcesTab';

type BrowseRoute = {
  key: 'sources' | 'plugins';
  title: string;
};

const routes: BrowseRoute[] = [
  { key: 'sources', title: getString('browseScreen.sources') },
  { key: 'plugins', title: getString('browseScreen.plugins') },
];

const BrowseScreen = ({ navigation }: BrowseScreenProps) => {
  const theme = useTheme();
  const { reduceAppAnimations = false } = useAppSettings();
  const { searchText, setSearchText, clearSearchbar } = useSearch();
  const layout = useWindowDimensions();

  const openGlobalSearch = useCallback(
    () => navigation.navigate('GlobalSearchScreen', {}),
    [navigation],
  );

  useEffect(
    () =>
      navigation.addListener('tabPress', event => {
        if (!navigation.isFocused()) return;

        event.preventDefault();
        openGlobalSearch();
      }),
    [navigation, openGlobalSearch],
  );

  const [installedPlugins = []] = useMMKVObject<PluginItem[]>(
    INSTALLED_PLUGINS_KEY,
  );
  const filteredInstalledPlugins = installedPlugins;
  type BrowseAllCardItem = MultiExtensionBrowseResult['items'][number] & {
    cover?: string;
    summary?: string;
    description?: string;
    categories?: string[];
    keywords?: string[];
  };
  const {
    preferredGenresTags,
    rejectedGenresTags,
    recentFilterKeywords,
    updateKittSettings,
  } = useKittSettings();
  const [browseAllVisible, setBrowseAllVisible] = useState(false);
  const [browseAllLoading, setBrowseAllLoading] = useState(false);
  const [browseAllItems, setBrowseAllItems] = useState<BrowseAllCardItem[]>([]);
  const [keywordFilter, setKeywordFilter] = useState('');
  const [quickIncludeInput, setQuickIncludeInput] = useState('');
  const [quickExcludeInput, setQuickExcludeInput] = useState('');
  const [quickIncludeChips, setQuickIncludeChips] = useState<string[]>([]);
  const [quickExcludeChips, setQuickExcludeChips] = useState<string[]>([]);
  const [applyPrefsFilter, setApplyPrefsFilter] = useState(true);

  const toStringArray = (value: unknown): string[] => {
    if (Array.isArray(value)) {
      return value
        .filter((v): v is string => typeof v === 'string')
        .map(v => v.trim())
        .filter(Boolean);
    }
    if (typeof value === 'string') {
      return value
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
    }
    return [];
  };

  const addQuickChip = useCallback(
    (
      rawValue: string,
      setter: React.Dispatch<React.SetStateAction<string[]>>,
      inputSetter: React.Dispatch<React.SetStateAction<string>>,
    ) => {
      const cleaned = rawValue.trim();
      if (!cleaned) return;
      setter(prev =>
        prev.some(c => c.toLowerCase() === cleaned.toLowerCase())
          ? prev
          : [...prev, cleaned],
      );
      inputSetter('');
    },
    [],
  );

  const removeQuickChip = useCallback(
    (chip: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
      setter(prev => prev.filter(c => c !== chip));
    },
    [],
  );

  const openBrowseAll = useCallback(async () => {
    setBrowseAllVisible(true);
    setBrowseAllLoading(true);
    try {
      const metaMap = new Map<
        string,
        {
          cover?: string;
          summary?: string;
          description?: string;
          genres?: string[];
          tags?: string[];
          categories?: string[];
          keywords?: string[];
        }
      >();
      const res = await browseAllInstalled(
        filteredInstalledPlugins.map((p: PluginItem) => ({
          id: p.id,
          name: p.name,
          fetchNovels: async (): Promise<MultiExtensionNovelItem[]> => {
            const { getPlugin } = await import('@plugins/pluginManager');
            const instance = getPlugin(p.id);
            if (!instance) return [];
            const novels = await instance.popularNovels(1, {
              showLatestNovels: false,
              filters: {},
            });
            return novels.map(n => {
              const raw = n as {
                summary?: string;
                description?: string;
                genres?: string | string[];
                tags?: string | string[];
                categories?: string | string[];
                keywords?: string | string[];
              };
              const id = `${p.id}:${n.path}`;
              const genres = toStringArray(raw.genres);
              const tags = toStringArray(raw.tags);
              const categories = toStringArray(raw.categories);
              const keywords = toStringArray(raw.keywords);
              metaMap.set(id, {
                cover: n.cover,
                summary: raw.summary,
                description: raw.description,
                genres,
                tags,
                categories,
                keywords,
              });
              return {
                id,
                name: n.name,
                path: n.path,
                pluginId: p.id,
                sourceName: p.name,
                summary: raw.summary,
                description: raw.description,
                genres,
                tags,
                categories,
                keywords,
              };
            });
          },
        })),
        {},
      );
      setBrowseAllItems(
        res.items.map(item => ({
          ...item,
          ...(metaMap.get(item.id) ?? {}),
        })),
      );
    } finally {
      setBrowseAllLoading(false);
    }
  }, [filteredInstalledPlugins]);

  const { filteredBrowseAllItems, browseQueryHadFallback } = useMemo(() => {
    const excludeChips = applyPrefsFilter
      ? [...quickExcludeChips, ...rejectedGenresTags]
      : quickExcludeChips;
    const matcher = compileBrowseMatcher({
      query: keywordFilter,
      includeChips: quickIncludeChips,
      excludeChips,
    });
    const preferred = preferredGenresTags
      .map(t => t.trim().toLowerCase())
      .filter(Boolean);

    const withHaystack = browseAllItems
      .map(item => ({ item, haystack: flattenNovelSearchHaystack(item) }))
      .filter(({ haystack }) => matcher.matches(haystack));

    if (applyPrefsFilter && preferred.length > 0) {
      withHaystack.sort((a, b) => {
        const aScore = preferred.filter(p =>
          matchesBrowseTerm(a.haystack, p),
        ).length;
        const bScore = preferred.filter(p =>
          matchesBrowseTerm(b.haystack, p),
        ).length;
        return bScore - aScore;
      });
    }

    return {
      filteredBrowseAllItems: withHaystack.map(entry => entry.item),
      browseQueryHadFallback: matcher.hadSyntaxFallback,
    };
  }, [
    browseAllItems,
    keywordFilter,
    quickIncludeChips,
    quickExcludeChips,
    applyPrefsFilter,
    rejectedGenresTags,
    preferredGenresTags,
  ]);

  const searchbarActions = useMemo(
    () =>
      [
        {
          accessibilityLabel: 'Browse All Installed',
          iconName: 'view-grid-outline',
          onPress: openBrowseAll,
        },
        {
          accessibilityLabel: getString('browseScreen.globalSearch'),
          iconName: 'book-search',
          onPress: openGlobalSearch,
        },
      ] as const,
    [openBrowseAll, openGlobalSearch],
  );

  const menuButtons = useMemo(
    () => [
      {
        title: getString('novelScreen.migrate'),
        onPress: () => navigation.navigate('Migration'),
      },
      {
        title: getString('browseScreen.repositories'),
        onPress: () =>
          navigation.navigate('MoreStack', {
            screen: 'SettingsStack',
            params: { screen: 'RespositorySettings' },
          }),
      },
      {
        title: getString('browseSettings'),
        onPress: () => navigation.navigate('BrowseSettings'),
      },
    ],
    [navigation],
  );

  const [index, setIndex] = React.useState(0);
  // Mounting the Plugins tab on its first tap freezes the tab switch, so mount
  // it offscreen once the Browse screen has settled instead.
  const [preloadPlugins, setPreloadPlugins] = useState(false);
  useEffect(() => runWhenIdle(() => setPreloadPlugins(true), 1000), []);
  const openPlugins = useCallback(() => setIndex(1), []);
  const navigationState = useMemo(() => ({ index, routes }), [index]);
  const initialLayout = useMemo(
    () => ({ width: layout.width }),
    [layout.width],
  );
  const indicatorStyle = useMemo(
    () => ({ backgroundColor: theme.primary, height: 3 }),
    [theme.primary],
  );
  const tabBarStyle = useMemo(
    () => ({
      backgroundColor: theme.surface,
      elevation: 0,
      borderBottomWidth: 1,
      borderBottomColor: theme.outlineVariant,
    }),
    [theme.outlineVariant, theme.surface],
  );
  const androidRipple = useMemo(
    () => ({ color: theme.rippleColor }),
    [theme.rippleColor],
  );

  const renderScene = useCallback(
    ({ route }: { route: BrowseRoute }) => {
      switch (route.key) {
        case 'plugins':
          return (
            <PluginsTab
              navigation={navigation}
              theme={theme}
              searchText={searchText}
            />
          );
        default:
          return (
            <SourcesTab
              navigation={navigation}
              onOpenPlugins={openPlugins}
              theme={theme}
              searchText={searchText}
            />
          );
      }
    },
    [navigation, openPlugins, searchText, theme],
  );

  const renderTabBar = useCallback(
    (props: TabBarProps<BrowseRoute>) => (
      <TopTabBar
        {...props}
        indicatorStyle={indicatorStyle}
        style={tabBarStyle}
        inactiveColor={theme.secondary}
        activeColor={theme.primary}
        android_ripple={androidRipple}
      />
    ),
    [
      androidRipple,
      indicatorStyle,
      tabBarStyle,
      theme.primary,
      theme.secondary,
    ],
  );

  return (
    <SafeAreaView excludeBottom>
      <SearchbarV2
        searchText={searchText}
        placeholder={getString('browseScreen.searchbar')}
        leftIcon="magnify"
        onChangeText={setSearchText}
        clearSearchbar={clearSearchbar}
        theme={theme}
        rightIcons={searchbarActions}
        menuButtons={menuButtons}
      />
      <TabView<BrowseRoute>
        animationEnabled={!reduceAppAnimations}
        navigationState={navigationState}
        initialLayout={initialLayout}
        renderScene={renderScene}
        onIndexChange={setIndex}
        renderTabBar={renderTabBar}
        lazy
        lazyPreloadDistance={preloadPlugins ? 1 : 0}
        swipeEnabled={false}
      />
      <Modal
        visible={browseAllVisible}
        animationType="slide"
        onRequestClose={() => setBrowseAllVisible(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: theme.outline,
            }}
          >
            <Text
              style={{
                color: theme.onSurface,
                fontSize: 18,
                fontWeight: '600',
              }}
            >
              Browse All Installed ({filteredBrowseAllItems.length})
            </Text>
            <Pressable onPress={() => setBrowseAllVisible(false)}>
              <Text style={{ color: theme.primary, fontSize: 15 }}>Close</Text>
            </Pressable>
          </View>
          <View
            style={{
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: theme.surfaceVariant,
              gap: 8,
            }}
          >
            <View
              style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}
            >
              <TextInput
                value={keywordFilter}
                onChangeText={setKeywordFilter}
                onSubmitEditing={() => {
                  const next = addRecentFilterKeyword(keywordFilter);
                  updateKittSettings({ recentFilterKeywords: next });
                }}
                placeholder='(BL OR yaoi OR "shounen ai") AND system -harem'
                placeholderTextColor={theme.onSurfaceVariant}
                autoCapitalize="none"
                autoCorrect={false}
                style={{
                  flex: 1,
                  color: theme.onSurface,
                  backgroundColor: theme.surfaceVariant,
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  fontSize: 13,
                }}
              />
              <Pressable
                onPress={() => setApplyPrefsFilter(prev => !prev)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor: applyPrefsFilter
                    ? theme.primaryContainer
                    : theme.surfaceVariant,
                }}
              >
                <Text
                  style={{
                    color: applyPrefsFilter
                      ? theme.onPrimaryContainer
                      : theme.onSurfaceVariant,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {applyPrefsFilter ? 'Prefs: ON' : 'Prefs: OFF'}
                </Text>
              </Pressable>
            </View>
            {browseQueryHadFallback && keywordFilter.trim() ? (
              <Text
                style={{
                  color: theme.onSurfaceVariant,
                  fontSize: 11,
                }}
              >
                Malformed boolean syntax recovered safely — check parentheses or
                operators.
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: theme.surfaceVariant,
                  borderRadius: 8,
                  paddingHorizontal: 8,
                }}
              >
                <TextInput
                  value={quickIncludeInput}
                  onChangeText={setQuickIncludeInput}
                  onSubmitEditing={() =>
                    addQuickChip(
                      quickIncludeInput,
                      setQuickIncludeChips,
                      setQuickIncludeInput,
                    )
                  }
                  placeholder="+ Include chip..."
                  placeholderTextColor={theme.onSurfaceVariant}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{
                    flex: 1,
                    color: theme.onSurface,
                    paddingVertical: 6,
                    fontSize: 12,
                  }}
                />
                <Pressable
                  onPress={() =>
                    addQuickChip(
                      quickIncludeInput,
                      setQuickIncludeChips,
                      setQuickIncludeInput,
                    )
                  }
                  hitSlop={6}
                >
                  <Text
                    style={{
                      color: theme.primary,
                      fontWeight: '700',
                      fontSize: 16,
                      paddingHorizontal: 4,
                    }}
                  >
                    +
                  </Text>
                </Pressable>
              </View>
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: theme.surfaceVariant,
                  borderRadius: 8,
                  paddingHorizontal: 8,
                }}
              >
                <TextInput
                  value={quickExcludeInput}
                  onChangeText={setQuickExcludeInput}
                  onSubmitEditing={() =>
                    addQuickChip(
                      quickExcludeInput,
                      setQuickExcludeChips,
                      setQuickExcludeInput,
                    )
                  }
                  placeholder="- Exclude chip..."
                  placeholderTextColor={theme.onSurfaceVariant}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{
                    flex: 1,
                    color: theme.onSurface,
                    paddingVertical: 6,
                    fontSize: 12,
                  }}
                />
                <Pressable
                  onPress={() =>
                    addQuickChip(
                      quickExcludeInput,
                      setQuickExcludeChips,
                      setQuickExcludeInput,
                    )
                  }
                  hitSlop={6}
                >
                  <Text
                    style={{
                      color: theme.error,
                      fontWeight: '700',
                      fontSize: 16,
                      paddingHorizontal: 4,
                    }}
                  >
                    −
                  </Text>
                </Pressable>
              </View>
            </View>
            {quickIncludeChips.length > 0 || quickExcludeChips.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {quickIncludeChips.map(chip => (
                  <Pressable
                    key={`inc:${chip}`}
                    onPress={() => removeQuickChip(chip, setQuickIncludeChips)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 12,
                      backgroundColor: theme.primaryContainer,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.onPrimaryContainer,
                        fontSize: 12,
                      }}
                    >
                      + {chip} ×
                    </Text>
                  </Pressable>
                ))}
                {quickExcludeChips.map(chip => (
                  <Pressable
                    key={`exc:${chip}`}
                    onPress={() => removeQuickChip(chip, setQuickExcludeChips)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 12,
                      backgroundColor: theme.errorContainer,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.onErrorContainer,
                        fontSize: 12,
                      }}
                    >
                      − {chip} ×
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            {recentFilterKeywords.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {recentFilterKeywords.map(kw => (
                  <Pressable
                    key={kw}
                    onPress={() => setKeywordFilter(kw)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 12,
                      backgroundColor: theme.secondaryContainer,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.onSecondaryContainer,
                        fontSize: 12,
                      }}
                    >
                      {kw}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
          {browseAllLoading ? (
            <ActivityIndicator
              size="large"
              color={theme.primary}
              style={{ marginTop: 32 }}
            />
          ) : (
            <FlatList
              data={filteredBrowseAllItems}
              keyExtractor={(item, idx) =>
                `${item.pluginId}:${item.path}:${idx}`
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    setBrowseAllVisible(false);
                    navigation.navigate('ReaderStack', {
                      screen: 'Novel',
                      params: {
                        pluginId: item.pluginId,
                        path: item.path,
                        name: item.name,
                        cover: item.cover,
                      },
                    });
                  }}
                  style={{
                    flexDirection: 'row',
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.surfaceVariant,
                  }}
                >
                  {item.cover ? (
                    <Image
                      source={{ uri: item.cover }}
                      style={{
                        width: 54,
                        height: 76,
                        borderRadius: 6,
                        backgroundColor: theme.surfaceVariant,
                      }}
                    />
                  ) : (
                    <View
                      style={{
                        width: 54,
                        height: 76,
                        borderRadius: 6,
                        backgroundColor: theme.surfaceVariant,
                      }}
                    />
                  )}
                  <View style={{ flex: 1, justifyContent: 'center' }}>
                    <Text
                      style={{
                        color: theme.onSurface,
                        fontSize: 15,
                        fontWeight: '600',
                      }}
                      numberOfLines={2}
                    >
                      {item.name}
                    </Text>
                    <Text
                      style={{
                        color: theme.primary,
                        fontSize: 12,
                        marginTop: 2,
                      }}
                    >
                      {item.sourceBadge}
                    </Text>
                    {item.summary ? (
                      <Text
                        style={{
                          color: theme.onSurfaceVariant,
                          fontSize: 12,
                          marginTop: 4,
                        }}
                        numberOfLines={2}
                      >
                        {item.summary}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

export default BrowseScreen;
