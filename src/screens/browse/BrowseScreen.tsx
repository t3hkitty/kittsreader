import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { TabView, type TabBarProps } from 'react-native-tab-view';
import {
  browseAllInstalled,
  type MultiExtensionBrowseResult,
  type MultiExtensionNovelItem,
} from '@services/multiExtensionBrowse';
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
  const [browseAllVisible, setBrowseAllVisible] = useState(false);
  const [browseAllLoading, setBrowseAllLoading] = useState(false);
  const [browseAllItems, setBrowseAllItems] = useState<
    MultiExtensionBrowseResult['items']
  >([]);

  const openBrowseAll = useCallback(async () => {
    setBrowseAllVisible(true);
    setBrowseAllLoading(true);
    try {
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
            return novels.map(n => ({
              id: `${p.id}:${n.path}`,
              name: n.name,
              path: n.path,
              pluginId: p.id,
              sourceName: p.name,
            }));
          },
        })),
        {},
      );
      setBrowseAllItems(res.items);
    } finally {
      setBrowseAllLoading(false);
    }
  }, [filteredInstalledPlugins]);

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
              Browse All Installed ({browseAllItems.length})
            </Text>
            <Pressable onPress={() => setBrowseAllVisible(false)}>
              <Text style={{ color: theme.primary, fontSize: 15 }}>Close</Text>
            </Pressable>
          </View>
          {browseAllLoading ? (
            <ActivityIndicator
              size="large"
              color={theme.primary}
              style={{ marginTop: 32 }}
            />
          ) : (
            <FlatList
              data={browseAllItems}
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
                      },
                    });
                  }}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.surfaceVariant,
                  }}
                >
                  <Text
                    style={{
                      color: theme.onSurface,
                      fontSize: 15,
                      fontWeight: '500',
                    }}
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  <Text
                    style={{
                      color: theme.onSurfaceVariant,
                      fontSize: 12,
                      marginTop: 2,
                    }}
                  >
                    {item.sourceBadge}
                  </Text>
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
