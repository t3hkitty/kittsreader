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

export interface KittSettings {
  epubDirectoryUri: string;
  autoExportEpubOnDownload: boolean;
  externalReaderId: ExternalReaderId;
}

const KITT_SETTINGS_KEY = 'KITT_READER_SETTINGS';

const DEFAULT_KITT_SETTINGS: KittSettings = {
  epubDirectoryUri: '',
  autoExportEpubOnDownload: false,
  externalReaderId: 'chooser',
};

export function getKittSettings(): KittSettings {
  return (
    getMMKVObject<KittSettings>(KITT_SETTINGS_KEY) ?? DEFAULT_KITT_SETTINGS
  );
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
