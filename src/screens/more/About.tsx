import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import * as Linking from 'expo-linking';
import { version } from '../../../package.json';

import { getString } from '@i18n/translations';
import { setStringAsync } from 'expo-clipboard';
import { useTheme } from '@hooks/persisted';
import { Dialog, List, SafeAreaView } from '@components';
import { MoreHeader } from './components/MoreHeader';
import { AboutScreenProps } from '@navigators/types';
import Config from '@env';

const GIT_HASH = Config.GIT_HASH;
const RELEASE_DATE = Config.RELEASE_DATE;
const BUILD_TYPE = Config.BUILD_TYPE;

const AboutScreen = ({ navigation }: AboutScreenProps) => {
  const theme = useTheme();
  const [kittyModalVisible, setKittyModalVisible] = useState(false);

  function getBuildName() {
    if (!GIT_HASH || !RELEASE_DATE || !BUILD_TYPE) {
      return `Custom build ${version}`;
    } else {
      const localDateTime = isNaN(Number(RELEASE_DATE))
        ? RELEASE_DATE
        : new Date(Number(RELEASE_DATE)).toLocaleString();
      if (BUILD_TYPE === 'Release') {
        return `${BUILD_TYPE} ${version} (${localDateTime})`;
      }
      return `${BUILD_TYPE} ${version} (${localDateTime}) Commit: ${GIT_HASH}`;
    }
  }
  return (
    <SafeAreaView excludeTop>
      <MoreHeader
        title={getString('common.about')}
        navigation={navigation}
        theme={theme}
        goBack={true}
      />
      <ScrollView style={styles.flex}>
        <List.Section>
          <List.Item
            title={getString('aboutScreen.version')}
            description={getBuildName()}
            theme={theme}
            onPress={() => {
              setStringAsync(getBuildName());
            }}
          />
          <List.Item
            title={getString('aboutScreen.whatsNew')}
            onPress={() =>
              Linking.openURL(
                `https://github.com/lnreader/lnreader/releases/tag/v${version}`,
              )
            }
            theme={theme}
          />
          <List.Divider theme={theme} />
          <List.Item
            title={getString('aboutScreen.website')}
            description="https://lnreader.app"
            onPress={() => Linking.openURL('https://lnreader.app')}
            theme={theme}
          />
          <List.Item
            title={getString('aboutScreen.discord')}
            description="https://discord.gg/QdcWN4MD63"
            onPress={() => Linking.openURL('https://discord.gg/QdcWN4MD63')}
            theme={theme}
          />
          <List.Item
            title={getString('aboutScreen.github')}
            description="https://github.com/lnreader/lnreader"
            onPress={() =>
              Linking.openURL('https://github.com/lnreader/lnreader')
            }
            theme={theme}
          />
          <List.Item
            title={getString('aboutScreen.plugins')}
            description="https://github.com/lnreader/lnreader-plugins"
            onPress={() =>
              Linking.openURL('https://github.com/lnreader/lnreader-plugins')
            }
            theme={theme}
          />
          <List.Item
            title={getString('aboutScreen.helpTranslate')}
            description="https://crowdin.com/project/lnreader"
            onPress={() =>
              Linking.openURL('https://crowdin.com/project/lnreader')
            }
            theme={theme}
          />
          <List.Divider theme={theme} />
          <List.Item
            title="KittsReader (小猫)"
            description="Fork features, repos & build notes"
            icon="cat"
            onPress={() => setKittyModalVisible(true)}
            theme={theme}
          />
        </List.Section>
      </ScrollView>
      <Dialog.Root
        visible={kittyModalVisible}
        onDismiss={() => setKittyModalVisible(false)}
      >
        <Dialog.Title>KittsReader (小猫)</Dialog.Title>
        <Dialog.Content>
          <ScrollView style={{ maxHeight: 360 }}>
            <Text style={{ color: theme.onSurface, lineHeight: 20 }}>
              {
                'All the real heavy lifting was done by the LNReader team — a code-hating kitty bravely donated tokens to the cause (and survived the Great Gradle Battle on minimum RAM before escaping to GitHub Actions) while Antigravity bolted on a few extra features:\n\n• Library: Multi-select Download All & Batch EPUB Export\n• Settings → Advanced: EPUB Directory, Auto-Export EPUB, and External Reader picker (Librera, KOReader, Moon+ Reader, ReadEra, PocketBook, or Choose Any)\n• Browse: Browse All Installed unified grid\n• More: Task Queue live elapsed timer\n• Cloudflare detection & Open-SLUM mirror plugins\n• Repos: t3hkitty/kittsreader & t3hkitty/lnr-exts'
              }
            </Text>
          </ScrollView>
        </Dialog.Content>
        <Dialog.Actions>
          <Dialog.Action
            title="GitHub"
            onPress={() =>
              Linking.openURL('https://github.com/t3hkitty/kittsreader')
            }
          />
          <Dialog.Action
            title="Close"
            onPress={() => setKittyModalVisible(false)}
          />
        </Dialog.Actions>
      </Dialog.Root>
    </SafeAreaView>
  );
};

export default AboutScreen;

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
