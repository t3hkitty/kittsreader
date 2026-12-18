import { useState } from 'react';

import { TextInput, RadioButton } from 'react-native-paper';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import NativeFile from '@modules/native-file';
import {
  EXTERNAL_READER_OPTIONS,
  type SecondarySortOption,
  useKittSettings,
} from '@hooks/persisted/useKittSettings';

import {
  deleteCachedNovels,
  useAppSettings,
  useTheme,
  useUserAgent,
} from '@hooks/persisted';
import { showToast } from '@utils/showToast';

import { getString } from '@i18n/translations';
import { useBoolean } from '@hooks';
import ConfirmationDialog from '@components/ConfirmationDialog/ConfirmationDialog';
import {
  deleteReadChaptersFromDb,
  clearUpdates,
} from '@database/queries/ChapterQueries';

import { Appbar, Dialog, List, SafeAreaView, SwitchItem } from '@components';
import { AdvancedSettingsScreenProps } from '@navigators/types';
import { getUserAgentSync } from 'react-native-device-info';
import CookieManager from '@preeternal/react-native-cookie-manager';
import { store } from '@plugins/helpers/storage';
import NativeDoh, { DohProviderId } from '@modules/native-doh';
import DohProviderDialog, { DOH_PROVIDERS } from './DohProviderDialog';
import { shareCrashLogs } from '@services/crashLogs';

const AdvancedSettings = ({ navigation }: AdvancedSettingsScreenProps) => {
  const theme = useTheme();
  const [isSharingCrashLogs, setIsSharingCrashLogs] = useState(false);
  const clearCookies = () => {
    CookieManager.clearAll();
    store.clearAll();
    showToast(getString('webview.cookiesCleared'));
  };

  const { userAgent, setUserAgent } = useUserAgent();
  const { siteCheckPrompt = true, setAppSettings } = useAppSettings();
  const [userAgentInput, setUserAgentInput] = useState(userAgent);
  const [dohProvider, setDohProvider] = useState<DohProviderId>(
    NativeDoh?.getProvider() ?? 0,
  );
  /**
   * Confirm Clear Database Dialog
   */
  const [clearDatabaseDialog, setClearDatabaseDialog] = useState(false);
  const showClearDatabaseDialog = () => setClearDatabaseDialog(true);
  const hideClearDatabaseDialog = () => setClearDatabaseDialog(false);

  const [clearUpdatesDialog, setClearUpdatesDialog] = useState(false);
  const showClearUpdatesDialog = () => setClearUpdatesDialog(true);
  const hideClearUpdatesDialog = () => setClearUpdatesDialog(false);
  const handleClearUpdates = async () => {
    try {
      await clearUpdates();
      showToast(getString('advancedSettingsScreen.clearUpdatesMessage'));
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error));
    }
  };

  const handleShareCrashLogs = async () => {
    setIsSharingCrashLogs(true);
    try {
      await shareCrashLogs();
    } catch (error) {
      showToast(getString('advancedSettingsScreen.shareCrashLogsFailed'));
    } finally {
      setIsSharingCrashLogs(false);
    }
  };

  const {
    value: deleteReadChaptersDialog,
    setTrue: showDeleteReadChaptersDialog,
    setFalse: hideDeleteReadChaptersDialog,
  } = useBoolean();

  const {
    value: userAgentModalVisible,
    setTrue: showUserAgentModal,
    setFalse: hideUserAgentModal,
  } = useBoolean();

  const {
    value: dohProviderDialogVisible,
    setTrue: showDohProviderDialog,
    setFalse: hideDohProviderDialog,
  } = useBoolean();

  const {
    epubDirectoryUri,
    autoExportEpubOnDownload,
    externalReaderId,
    preferredGenresTags,
    rejectedGenresTags,
    libraryCardViewEnabled,
    secondarySort,
    updateKittSettings,
  } = useKittSettings();
  const [readerDialogVisible, setReaderDialogVisible] = useState(false);
  const [secondarySortDialogVisible, setSecondarySortDialogVisible] =
    useState(false);
  const [preferredDialogVisible, setPreferredDialogVisible] = useState(false);
  const [rejectedDialogVisible, setRejectedDialogVisible] = useState(false);
  const [preferredInput, setPreferredInput] = useState(
    preferredGenresTags.join(', '),
  );
  const [rejectedInput, setRejectedInput] = useState(
    rejectedGenresTags.join(', '),
  );

  const selectedReaderLabel =
    EXTERNAL_READER_OPTIONS.find(o => o.id === externalReaderId)?.label ??
    EXTERNAL_READER_OPTIONS[0].label;

  const handlePickEpubDirectory = async () => {
    try {
      const result = await NativeFile.pickDirectory();
      if (result?.uri) {
        updateKittSettings({ epubDirectoryUri: result.uri });
        showToast('EPUB directory updated');
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error));
    }
  };

  const dohProviderLabel =
    DOH_PROVIDERS.find(provider => provider.id === dohProvider)?.label ??
    DOH_PROVIDERS[0].label;

  return (
    <SafeAreaView excludeTop>
      <Appbar
        mode="small"
        title={getString('advancedSettings')}
        handleGoBack={() => navigation.goBack()}
        theme={theme}
      />
      <ScrollView>
        <List.Section>
          <List.SubHeader theme={theme}>
            KittsReader (EPUB & External Reader)
          </List.SubHeader>
          <List.Item
            title="EPUB Directory"
            description={
              epubDirectoryUri
                ? decodeURIComponent(epubDirectoryUri)
                : 'Tap to select folder for EPUB shelf & auto-export'
            }
            onPress={handlePickEpubDirectory}
            theme={theme}
          />
          <SwitchItem
            label="Auto-Export EPUB on Download Complete"
            description="Automatically save finished novel downloads as .epub into your EPUB Directory"
            value={autoExportEpubOnDownload}
            onPress={() =>
              updateKittSettings({
                autoExportEpubOnDownload: !autoExportEpubOnDownload,
              })
            }
            theme={theme}
          />
          <List.Item
            title="External EPUB Reader"
            description={selectedReaderLabel}
            onPress={() => setReaderDialogVisible(true)}
            theme={theme}
          />
          <List.Item
            title="Preferred Genres & Tags"
            description={
              preferredGenresTags.length
                ? preferredGenresTags.join(', ')
                : 'Tap to add comma-separated genres/tags'
            }
            onPress={() => {
              setPreferredInput(preferredGenresTags.join(', '));
              setPreferredDialogVisible(true);
            }}
            theme={theme}
          />
          <List.Item
            title="Rejected Genres & Tags"
            description={
              rejectedGenresTags.length
                ? rejectedGenresTags.join(', ')
                : 'Tap to hide matching genres/tags in Browse'
            }
            onPress={() => {
              setRejectedInput(rejectedGenresTags.join(', '));
              setRejectedDialogVisible(true);
            }}
            theme={theme}
          />
          <SwitchItem
            label="Library Detailed Card View"
            description="Cover on left, title + description + plugin badge on right"
            value={libraryCardViewEnabled}
            onPress={() =>
              updateKittSettings({
                libraryCardViewEnabled: !libraryCardViewEnabled,
              })
            }
            theme={theme}
          />
          <List.Item
            title="Secondary Sort (Double Sort)"
            description={`Tie-breaker: ${secondarySort}`}
            onPress={() => setSecondarySortDialogVisible(true)}
            theme={theme}
          />
        </List.Section>
        <List.Section>
          <List.SubHeader theme={theme}>
            {getString('advancedSettingsScreen.diagnostics')}
          </List.SubHeader>
          <List.Item
            title={getString('advancedSettingsScreen.shareCrashLogs')}
            description={getString(
              'advancedSettingsScreen.shareCrashLogsDescription',
            )}
            disabled={isSharingCrashLogs}
            onPress={handleShareCrashLogs}
            theme={theme}
          />
        </List.Section>
        <List.Section>
          <List.SubHeader theme={theme}>
            {getString('advancedSettingsScreen.dataManagement')}
          </List.SubHeader>
          <List.Item
            title={getString('advancedSettingsScreen.clearCachedNovels')}
            description={getString(
              'advancedSettingsScreen.clearCachedNovelsDesc',
            )}
            onPress={showClearDatabaseDialog}
            theme={theme}
          />
          <List.Item
            title={getString('advancedSettingsScreen.clearUpdatesTab')}
            description={getString(
              'advancedSettingsScreen.clearupdatesTabDesc',
            )}
            onPress={showClearUpdatesDialog}
            theme={theme}
          />
          <List.Item
            title={getString('advancedSettingsScreen.deleteReadChapters')}
            onPress={showDeleteReadChaptersDialog}
            theme={theme}
          />
        </List.Section>
        <List.Section>
          <List.SubHeader theme={theme}>
            {getString('advancedSettingsScreen.networking')}
          </List.SubHeader>
          <List.Item
            title={getString('webview.clearCookies')}
            onPress={clearCookies}
            theme={theme}
          />
          <SwitchItem
            label={getString('advancedSettingsScreen.siteCheckPrompt')}
            description={getString(
              'advancedSettingsScreen.siteCheckPromptDescription',
            )}
            value={siteCheckPrompt}
            onPress={() =>
              setAppSettings({ siteCheckPrompt: !siteCheckPrompt })
            }
            theme={theme}
          />
          {Platform.OS === 'android' && NativeDoh ? (
            <List.Item
              title={getString('advancedSettingsScreen.dnsOverHttps')}
              description={dohProviderLabel}
              onPress={showDohProviderDialog}
              theme={theme}
            />
          ) : null}
          <List.Item
            title={getString('advancedSettingsScreen.userAgent')}
            description={userAgent}
            onPress={showUserAgentModal}
            theme={theme}
          />
        </List.Section>
      </ScrollView>
      <ConfirmationDialog
        title={getString('advancedSettingsScreen.deleteReadChapters')}
        confirmLabel={getString('common.delete')}
        message={getString(
          'advancedSettingsScreen.deleteReadChaptersDialogTitle',
        )}
        visible={deleteReadChaptersDialog}
        onConfirm={deleteReadChaptersFromDb}
        onDismiss={hideDeleteReadChaptersDialog}
      />
      <ConfirmationDialog
        title={getString('advancedSettingsScreen.clearCachedNovels')}
        confirmLabel={getString('common.clear')}
        message={getString('advancedSettingsScreen.clearDatabaseWarning')}
        visible={clearDatabaseDialog}
        onConfirm={deleteCachedNovels}
        onDismiss={hideClearDatabaseDialog}
      />
      <ConfirmationDialog
        title={getString('advancedSettingsScreen.clearUpdatesTab')}
        confirmLabel={getString('common.clear')}
        message={getString('advancedSettingsScreen.clearUpdatesWarning')}
        visible={clearUpdatesDialog}
        onConfirm={handleClearUpdates}
        onDismiss={hideClearUpdatesDialog}
      />

      <DohProviderDialog
        provider={dohProvider}
        visible={dohProviderDialogVisible}
        onDismiss={hideDohProviderDialog}
        onSelect={setDohProvider}
      />

      <Dialog.Root
        visible={userAgentModalVisible}
        onDismiss={hideUserAgentModal}
      >
        <Dialog.Title>
          {getString('advancedSettingsScreen.userAgent')}
        </Dialog.Title>
        <Dialog.Description>{userAgent}</Dialog.Description>
        <Dialog.Content>
          <TextInput
            multiline
            mode="outlined"
            defaultValue={userAgent}
            onChangeText={text => setUserAgentInput(text.trim())}
            placeholderTextColor={theme.onSurfaceDisabled}
            underlineColor={theme.outline}
            style={[{ color: theme.onSurface }, styles.textInput]}
            theme={{ colors: { ...theme } }}
          />
        </Dialog.Content>
        <Dialog.Actions>
          <Dialog.Action
            onPress={() => {
              setUserAgent(getUserAgentSync());
              hideUserAgentModal();
            }}
            title={getString('common.reset')}
          />
          <Dialog.Action
            onPress={() => {
              setUserAgent(userAgentInput);
              hideUserAgentModal();
            }}
            title={getString('common.save')}
          />
        </Dialog.Actions>
      </Dialog.Root>
      <Dialog.Root
        visible={readerDialogVisible}
        onDismiss={() => setReaderDialogVisible(false)}
      >
        <Dialog.Title>External EPUB Reader</Dialog.Title>
        <Dialog.Content>
          <RadioButton.Group
            value={externalReaderId}
            onValueChange={val => {
              updateKittSettings({
                externalReaderId: val as typeof externalReaderId,
              });
              setReaderDialogVisible(false);
            }}
          >
            {EXTERNAL_READER_OPTIONS.map(option => (
              <RadioButton.Item
                key={option.id}
                label={option.label}
                value={option.id}
                labelStyle={{ color: theme.onSurface }}
              />
            ))}
          </RadioButton.Group>
        </Dialog.Content>
      </Dialog.Root>
      <Dialog.Root
        visible={secondarySortDialogVisible}
        onDismiss={() => setSecondarySortDialogVisible(false)}
      >
        <Dialog.Title>Secondary Sort (Double Sort)</Dialog.Title>
        <Dialog.Content>
          <RadioButton.Group
            value={secondarySort}
            onValueChange={val => {
              updateKittSettings({
                secondarySort: val as SecondarySortOption,
              });
              setSecondarySortDialogVisible(false);
            }}
          >
            {(
              [
                ['none', 'None'],
                ['alphabetical', 'Alphabetical'],
                ['unread', 'Unread Count'],
                ['dateAdded', 'Date Added'],
              ] as const
            ).map(([value, label]) => (
              <RadioButton.Item
                key={value}
                label={label}
                value={value}
                labelStyle={{ color: theme.onSurface }}
              />
            ))}
          </RadioButton.Group>
        </Dialog.Content>
      </Dialog.Root>
      <Dialog.Root
        visible={preferredDialogVisible}
        onDismiss={() => setPreferredDialogVisible(false)}
      >
        <Dialog.Title>Preferred Genres & Tags</Dialog.Title>
        <Dialog.Content>
          <TextInput
            mode="outlined"
            placeholder="e.g. Fantasy, LitRPG, Progression"
            value={preferredInput}
            onChangeText={setPreferredInput}
            style={{ color: theme.onSurface }}
            theme={{ colors: { ...theme } }}
          />
        </Dialog.Content>
        <Dialog.Actions>
          <Dialog.Action
            title="Cancel"
            onPress={() => setPreferredDialogVisible(false)}
          />
          <Dialog.Action
            title="Save"
            onPress={() => {
              updateKittSettings({
                preferredGenresTags: preferredInput
                  .split(',')
                  .map(s => s.trim())
                  .filter(Boolean),
              });
              setPreferredDialogVisible(false);
            }}
          />
        </Dialog.Actions>
      </Dialog.Root>
      <Dialog.Root
        visible={rejectedDialogVisible}
        onDismiss={() => setRejectedDialogVisible(false)}
      >
        <Dialog.Title>Rejected Genres & Tags</Dialog.Title>
        <Dialog.Content>
          <TextInput
            mode="outlined"
            placeholder="e.g. Harem, Yaoi, MTL"
            value={rejectedInput}
            onChangeText={setRejectedInput}
            style={{ color: theme.onSurface }}
            theme={{ colors: { ...theme } }}
          />
        </Dialog.Content>
        <Dialog.Actions>
          <Dialog.Action
            title="Cancel"
            onPress={() => setRejectedDialogVisible(false)}
          />
          <Dialog.Action
            title="Save"
            onPress={() => {
              updateKittSettings({
                rejectedGenresTags: rejectedInput
                  .split(',')
                  .map(s => s.trim())
                  .filter(Boolean),
              });
              setRejectedDialogVisible(false);
            }}
          />
        </Dialog.Actions>
      </Dialog.Root>
    </SafeAreaView>
  );
};

export default AdvancedSettings;

const styles = StyleSheet.create({
  textInput: {
    borderRadius: 14,
    fontSize: 12,
    height: 120,
  },
});
