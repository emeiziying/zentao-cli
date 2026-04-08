import test from 'node:test';
import assert from 'node:assert/strict';

import {CliError} from '../src/errors.ts';
import {inferErrorOutputModeFromArgv, writeError} from '../src/output.ts';

test('writeError renders human-readable text in text mode', () => {
  const chunks: string[] = [];
  writeError(
    {write(chunk: string) { chunks.push(chunk); }},
    new CliError('REQUEST_FAILED', 'boom', {
      status: 500,
      details: {reason: 'server'},
    }),
    'text'
  );

  const output = chunks.join('');
  assert.match(output, /^Error \[REQUEST_FAILED\]: boom$/m);
  assert.match(output, /^status: 500$/m);
  assert.match(output, /^details: \{"reason":"server"\}$/m);
});

test('writeError renders structured json in json mode', () => {
  const chunks: string[] = [];
  writeError(
    {write(chunk: string) { chunks.push(chunk); }},
    new CliError('MISSING_ARGUMENT', 'need account'),
    'json'
  );

  assert.equal(chunks.join('').trim(), '{"ok":false,"error":{"code":"MISSING_ARGUMENT","message":"need account"}}');
});

test('inferErrorOutputModeFromArgv respects explicit json flags', () => {
  assert.equal(inferErrorOutputModeFromArgv(['--json'], true), 'json');
  assert.equal(inferErrorOutputModeFromArgv(['--pretty'], true), 'json-pretty');
  assert.equal(inferErrorOutputModeFromArgv(['--format', 'json'], true), 'json');
  assert.equal(inferErrorOutputModeFromArgv(['--format', 'text'], true), 'text');
  assert.equal(inferErrorOutputModeFromArgv([], false), 'json');
});
