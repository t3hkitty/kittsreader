import test from 'node:test';
import assert from 'node:assert/strict';
import { runBatchEpubExport } from '../.kitts-test-dist/batchEpubExport.js';

test('runBatchEpubExport runs sequentially, skips existing, isolates errors, and returns summary', async () => {
  const order = [];
  const res = await runBatchEpubExport(
    [
      { id: 1, name: 'Book A', pluginId: 'p1' },
      { id: 2, name: 'Book B', pluginId: 'p1' },
      { id: 3, name: 'Book C', pluginId: 'p1' }
    ],
    {
      safDirectoryUri: 'content://saf/epubs',
      existsInSaf: async (_dir, novel) => novel.id === 1,
      exportSingleEpub: async (_dir, novel) => {
        order.push(novel.name);
        if (novel.id === 2) throw new Error('Write failed');
      }
    }
  );

  assert.deepEqual(order, ['Book B', 'Book C']);
  assert.deepEqual(res.skipped, ['Book A']);
  assert.deepEqual(res.succeeded, ['Book C']);
  assert.equal(res.failed.length, 1);
  assert.equal(res.failed[0].title, 'Book B');
});
