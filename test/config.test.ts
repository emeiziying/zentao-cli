import test from 'node:test';
import assert from 'node:assert/strict';

import {getConfigPaths, normalizeBaseUrl} from '../src/config.ts';

test('normalizeBaseUrl trims /api.php/v1 and trailing slash', () => {
  assert.equal(normalizeBaseUrl('https://zentao.example.com/api.php/v1/'), 'https://zentao.example.com');
  assert.equal(normalizeBaseUrl('https://zentao.example.com/root/'), 'https://zentao.example.com/root');
});

test('getConfigPaths uses macOS application support by default', () => {
  const paths = getConfigPaths({
    env: {},
    platform: 'darwin',
    homeDir: '/Users/example',
  });

  assert.equal(paths.dir, '/Users/example/Library/Application Support/zentao-cli');
  assert.equal(paths.file, '/Users/example/Library/Application Support/zentao-cli/config.json');
});

test('getConfigPaths prefers XDG_CONFIG_HOME when present', () => {
  const paths = getConfigPaths({
    env: {XDG_CONFIG_HOME: '/tmp/config-root'},
    platform: 'darwin',
    homeDir: '/Users/example',
  });

  assert.equal(paths.file, '/tmp/config-root/zentao-cli/config.json');
});
