import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveApiUrl } from '../src/services/resolveApiUrl.ts';

test('local laptops, phones, and Android emulators can resolve the API automatically', () => {
  assert.equal(resolveApiUrl({ development: true, platform: 'web', webHost: 'localhost' }), 'http://localhost:3000');
  assert.equal(resolveApiUrl({ development: true, platform: 'ios', expoHost: '192.168.0.42:8081' }), 'http://192.168.0.42:3000');
  assert.equal(resolveApiUrl({ development: true, platform: 'android', expoHost: '127.0.0.1:8081' }), 'http://10.0.2.2:3000');
  assert.equal(resolveApiUrl({ development: true, platform: 'ios', expoHost: 'demo.exp.direct:80' }), undefined);
});

test('hosted clients use the configured HTTPS backend without falling back to an insecure URL', () => {
  const production = { development: false, platform: 'web', webHost: 'localhost' };
  assert.equal(resolveApiUrl({ ...production, override: ' https://api.example.org/ ' }), 'https://api.example.org');
  assert.equal(resolveApiUrl(production), undefined);
  for (const override of ['http://api.example.org', 'https://user@api.example.org', 'https://api.example.org/?key=test', 'javascript:alert(0)', 'bad URL']) {
    assert.equal(resolveApiUrl({ ...production, override }), undefined);
  }
});
