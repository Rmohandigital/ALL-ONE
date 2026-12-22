import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApiUrl, resolveApiBase } from './apiUrl.ts';

test('ignores 127.0.0.1/localhost VITE_API_BASE_URL when app runs on a remote HTTPS host', () => {
  const remoteOrigin = 'https://ais-dev-u5hmk3ytogxsow3fdhq6fl-487728051763.asia-southeast1.run.app';
  assert.equal(resolveApiBase('http://127.0.0.1:3000', remoteOrigin), '');
  assert.equal(resolveApiBase('http://localhost:3000/', remoteOrigin), '');
  assert.equal(buildApiUrl('/api/math/solve', 'http://127.0.0.1:3000', remoteOrigin), '/api/math/solve');
});

test('blocks HTTP backend URLs when page is served over HTTPS (mixed content protection)', () => {
  assert.equal(resolveApiBase('http://my-api.example.com', 'https://myapp.example.com'), '');
  assert.equal(
    buildApiUrl('/api/math/solve', 'https://my-api.example.com/', 'https://myapp.example.com'),
    'https://my-api.example.com/api/math/solve'
  );
});

test('allows split local development (127.0.0.1:5500 -> 127.0.0.1:3000) and simplifies same-origin', () => {
  assert.equal(
    resolveApiBase('http://127.0.0.1:3000', 'http://127.0.0.1:5500'),
    'http://127.0.0.1:3000'
  );
  assert.equal(resolveApiBase('http://127.0.0.1:3000', 'http://127.0.0.1:3000'), '');
  assert.equal(resolveApiBase('', 'http://localhost:3000'), '');
  assert.equal(resolveApiBase('not-a-url', 'https://myapp.example.com'), '');
});
