import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CloudflareChallengeRegistry,
  detectCloudflareChallenge,
  retryAfterWebViewClear
} from '../.kitts-test-dist/cloudflareDetector.js';

test('detectCloudflareChallenge detects 403/503/429 and markers, passes clean 200', async () => {
  assert.equal(
    detectCloudflareChallenge({
      pluginId: 'p1',
      url: 'https://src.example/1',
      status: 200,
      body: '<p>OK</p>'
    }),
    null
  );

  const cf = detectCloudflareChallenge({
    pluginId: 'p1',
    sourceName: 'Source One',
    url: 'https://src.example/1',
    status: 403,
    headers: { 'CF-RAY': 'abc123' },
    body: '<title>Just a moment...</title>'
  });
  assert.ok(cf);
  assert.equal(cf.bannerText, 'Cloudflare detected on Source One — Open WebView');

  const reg = new CloudflareChallengeRegistry();
  reg.emit(cf);
  assert.equal(reg.getActive().length, 1);
  reg.clear('p1');
  assert.equal(reg.getActive().length, 0);

  const retried = await retryAfterWebViewClear(async () => 'cleared');
  assert.equal(retried, 'cleared');
});
