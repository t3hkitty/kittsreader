import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExternalEpubIntent,
  pairExportedEpubWithNovel,
  parseEpubSidecarYaml,
  PREFERRED_READER_PACKAGES,
  serializeEpubSidecarYaml
} from '../.kitts-test-dist/externalEpubBridge.js';

test('externalEpubBridge pairs exported EPUBs, builds Librera ACTION_VIEW intent, and round-trips AnyMD YAML sidecar', () => {
  const nowMs = Date.parse('2026-12-17T19:58:00.000Z');
  const card = pairExportedEpubWithNovel(
    { id: 42, name: 'Winnie-the-Pooh', pluginId: 'openlib-extended', author: 'A. A. Milne' },
    'content://com.android.externalstorage.documents/document/primary%3ABooks%2Fpooh.epub',
    PREFERRED_READER_PACKAGES.librera,
    nowMs
  );

  assert.equal(card.badge, 'EPUB');
  assert.equal(card.capturedAtPt, '20261217-1158');

  const intent = buildExternalEpubIntent(card);
  assert.equal(intent.action, 'android.intent.action.VIEW');
  assert.equal(intent.type, 'application/epub+zip');
  assert.equal(intent.packageName, PREFERRED_READER_PACKAGES.librera);

  const yaml = serializeEpubSidecarYaml(card, { custom_shelf: 'hundred-acre-wood' });
  const parsed = parseEpubSidecarYaml(yaml);
  assert.equal(parsed.card.title, 'Winnie-the-Pooh');
  assert.equal(parsed.card.sourceNovelId, 42);
  assert.equal(parsed.unknownKeys.custom_shelf, 'hundred-acre-wood');
});
