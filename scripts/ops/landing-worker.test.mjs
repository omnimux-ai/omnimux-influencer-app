import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../../landing/_worker.js';

function createEnv() {
  const calls = [];
  return {
    calls,
    env: {
      ASSETS: {
        async fetch(request) {
          calls.push(request.url);
          return new Response('ok', {
            status: 200,
            headers: { 'X-Asset-Pass': '1' },
          });
        },
      },
    },
  };
}

test('redirects legacy starmiro.omnimux.ai root to museher.omnimux.ai with 301', async () => {
  const { env, calls } = createEnv();
  const res = await worker.fetch(new Request('https://starmiro.omnimux.ai/'), env);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://museher.omnimux.ai/');
  assert.deepEqual(calls, []);
});

test('redirects legacy starmiro.omnimux.ai subpaths preserving query string', async () => {
  const { env, calls } = createEnv();
  const res = await worker.fetch(
    new Request('https://starmiro.omnimux.ai/privacy?lang=zh'),
    env,
  );
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://museher.omnimux.ai/privacy?lang=zh');
  assert.deepEqual(calls, []);
});

test('passes legacy version manifest and AASA through to ASSETS without redirecting', async () => {
  for (const url of [
    'https://starmiro.omnimux.ai/version-global.json',
    'https://starmiro.omnimux.ai/.well-known/apple-app-site-association',
  ]) {
    const { env, calls } = createEnv();
    const res = await worker.fetch(new Request(url), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-asset-pass'), '1');
    assert.deepEqual(calls, [url]);
  }
});

test('passes canonical museher.omnimux.ai and pages.dev requests through to ASSETS', async () => {
  for (const url of [
    'https://museher.omnimux.ai/',
    'https://museher.omnimux.ai/privacy?lang=zh',
    'https://starmiro-landing.pages.dev/',
  ]) {
    const { env, calls } = createEnv();
    const res = await worker.fetch(new Request(url), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-asset-pass'), '1');
    assert.deepEqual(calls, [url]);
  }
});
