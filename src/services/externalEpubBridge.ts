export const PREFERRED_READER_PACKAGES = {
  librera: 'com.foobnix.pro.pdf.reader',
  libreraFree: 'com.foobnix.pdf.reader',
  koreader: 'org.koreader.launcher',
} as const;

export interface ExternalEpubCard {
  id: string;
  title: string;
  author?: string;
  coverUri?: string;
  epubUri: string;
  sourceNovelId?: number;
  sourcePluginId?: string;
  preferredReaderPackage?: string;
  capturedAtPt: string;
  badge: 'EPUB';
}

export interface AndroidViewIntentPayload {
  action: 'android.intent.action.VIEW';
  data: string;
  type: 'application/epub+zip';
  flags: ['FLAG_GRANT_READ_URI_PERMISSION'];
  packageName?: string;
}

export function formatPacificZettelTimestamp(nowMs = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(nowMs));
  const get = (t: Intl.DateTimeFormatPartTypes): string =>
    parts.find(p => p.type === t)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}${get('month')}${get('day')}-${hour}${get('minute')}`;
}

export function buildExternalEpubIntent(
  card: ExternalEpubCard,
  readerPackage = card.preferredReaderPackage ??
    PREFERRED_READER_PACKAGES.librera,
): AndroidViewIntentPayload {
  return {
    action: 'android.intent.action.VIEW',
    data: card.epubUri,
    type: 'application/epub+zip',
    flags: ['FLAG_GRANT_READ_URI_PERMISSION'],
    packageName: readerPackage || undefined,
  };
}

export function pairExportedEpubWithNovel(
  novel: {
    id: number;
    name: string;
    pluginId: string;
    author?: string;
    coverUri?: string;
  },
  epubUri: string,
  readerPackage = PREFERRED_READER_PACKAGES.librera,
  nowMs = Date.now(),
): ExternalEpubCard {
  return {
    id: `epub_${novel.id}`,
    title: novel.name,
    author: novel.author,
    coverUri: novel.coverUri,
    epubUri,
    sourceNovelId: novel.id,
    sourcePluginId: novel.pluginId,
    preferredReaderPackage: readerPackage,
    capturedAtPt: formatPacificZettelTimestamp(nowMs),
    badge: 'EPUB',
  };
}

export function serializeEpubSidecarYaml(
  card: ExternalEpubCard,
  extraUnknownKeys: Record<string, string> = {},
): string {
  const lines = [
    '---',
    `id: "${card.id}"`,
    `title: "${card.title.replace(/"/g, '\\"')}"`,
    ...(card.author ? [`author: "${card.author.replace(/"/g, '\\"')}"`] : []),
    `epub_uri: "${card.epubUri}"`,
    `captured_at_pt: "${card.capturedAtPt}"`,
    `preferred_reader: "${card.preferredReaderPackage ?? PREFERRED_READER_PACKAGES.librera}"`,
    'plugin_meta:',
    '  kittsreader:',
    `    badge: "${card.badge}"`,
    ...(card.sourceNovelId !== undefined
      ? [`    source_novel_id: ${card.sourceNovelId}`]
      : []),
    ...(card.sourcePluginId
      ? [`    source_plugin_id: "${card.sourcePluginId}"`]
      : []),
  ];

  for (const [k, v] of Object.entries(extraUnknownKeys)) {
    lines.push(`${k}: "${v.replace(/"/g, '\\"')}"`);
  }

  lines.push('---', '');
  return lines.join('\n');
}

export function parseEpubSidecarYaml(yamlText: string): {
  card: Partial<ExternalEpubCard>;
  unknownKeys: Record<string, string>;
} {
  const card: Partial<ExternalEpubCard> = { badge: 'EPUB' };
  const unknownKeys: Record<string, string> = {};
  let inPluginMeta = false;

  for (const raw of yamlText.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '---' || trimmed.startsWith('#')) continue;
    if (trimmed === 'plugin_meta:') {
      inPluginMeta = true;
      continue;
    }
    if (inPluginMeta && raw.startsWith('  ')) {
      const idx = trimmed.indexOf(':');
      if (idx !== -1) {
        const k = trimmed.slice(0, idx).trim();
        const v = trimmed
          .slice(idx + 1)
          .trim()
          .replace(/^["']|["']$/g, '');
        if (k === 'source_novel_id') card.sourceNovelId = Number(v);
        if (k === 'source_plugin_id') card.sourcePluginId = v;
      }
      continue;
    }
    inPluginMeta = false;
    const idx = trimmed.indexOf(':');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed
      .slice(idx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (key === 'id') card.id = val;
    else if (key === 'title') card.title = val;
    else if (key === 'author') card.author = val;
    else if (key === 'epub_uri') card.epubUri = val;
    else if (key === 'captured_at_pt') card.capturedAtPt = val;
    else if (key === 'preferred_reader') card.preferredReaderPackage = val;
    else unknownKeys[key] = val;
  }

  return { card, unknownKeys };
}
