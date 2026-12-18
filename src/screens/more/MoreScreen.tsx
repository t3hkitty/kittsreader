import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { getString } from '@i18n/translations';

import { List, SafeAreaView, SwitchItem } from '@components';

import { MoreHeader } from './components/MoreHeader';
import { useLibrarySettings, useTheme } from '@hooks/persisted';
import { MoreStackScreenProps } from '@navigators/types';
import { QueuedBackgroundTask } from '@services/backgroundTasks';
import { useBackgroundTasks } from '@hooks/persisted/useBackgroundTasks';

const countTasks = (tasks: QueuedBackgroundTask[]) => tasks.length;

const formatTimer = (totalSeconds: number) => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const MoreScreen = ({ navigation }: MoreStackScreenProps) => {
  const theme = useTheme();
  const taskCount = useBackgroundTasks(countTasks);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (taskCount <= 0) {
      setElapsedSec(0);
      return;
    }
    const id = setInterval(() => {
      setElapsedSec(prev => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [taskCount]);
  const {
    incognitoMode = false,
    downloadedOnlyMode = false,
    setLibrarySettings,
  } = useLibrarySettings();

  const enableDownloadedOnlyMode = () =>
    setLibrarySettings({ downloadedOnlyMode: !downloadedOnlyMode });

  const enableIncognitoMode = () =>
    setLibrarySettings({ incognitoMode: !incognitoMode });

  useEffect(
    () =>
      navigation.addListener('tabPress', e => {
        if (navigation.isFocused()) {
          e.preventDefault();

          navigation.navigate('MoreStack', {
            screen: 'SettingsStack',
            params: {
              screen: 'Settings',
            },
          });
        }
      }),
    [navigation],
  );

  return (
    <SafeAreaView excludeTop excludeBottom>
      <ScrollView>
        <MoreHeader
          // status bar is translucent, text could be mess with it
          title={''}
          navigation={navigation}
          theme={theme}
        />
        <List.Section>
          <SwitchItem
            icon="cloud-off-outline"
            label={getString('moreScreen.downloadOnly')}
            description={getString('moreScreen.downloadOnlyDesc')}
            value={downloadedOnlyMode}
            onPress={enableDownloadedOnlyMode}
            theme={theme}
          />
          <SwitchItem
            icon="glasses"
            label={getString('moreScreen.incognitoMode')}
            description={getString('moreScreen.incognitoModeDesc')}
            value={incognitoMode}
            onPress={enableIncognitoMode}
            theme={theme}
          />
          <List.Divider theme={theme} />
          <List.Item
            title={'Task Queue'}
            description={
              taskCount > 0
                ? `${taskCount} remaining • ${formatTimer(elapsedSec)}`
                : ''
            }
            icon="progress-download"
            onPress={() =>
              navigation.navigate('MoreStack', {
                screen: 'TaskQueue',
              })
            }
            theme={theme}
          />
          <List.Item
            title={getString('common.downloads')}
            icon="folder-download"
            onPress={() =>
              navigation.navigate('MoreStack', {
                screen: 'Downloads',
              })
            }
            theme={theme}
          />
          <List.Item
            title={getString('common.categories')}
            icon="label-outline"
            onPress={() =>
              navigation.navigate('MoreStack', {
                screen: 'Categories',
              })
            }
            theme={theme}
          />
          <List.Item
            title={getString('statsScreen.title')}
            icon="chart-line"
            onPress={() =>
              navigation.navigate('MoreStack', {
                screen: 'Statistics',
              })
            }
            theme={theme}
          />
          <List.Divider theme={theme} />
          <List.Item
            title={getString('common.settings')}
            icon="cog-outline"
            onPress={() =>
              navigation.navigate('MoreStack', {
                screen: 'SettingsStack',
                params: {
                  screen: 'Settings',
                },
              })
            }
            theme={theme}
          />
          <List.Item
            title={getString('common.about')}
            icon="information-outline"
            onPress={() =>
              navigation.navigate('MoreStack', {
                screen: 'About',
              })
            }
            theme={theme}
          />
        </List.Section>
      </ScrollView>
    </SafeAreaView>
  );
};

export default MoreScreen;
