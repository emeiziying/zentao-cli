import test from 'node:test';
import assert from 'node:assert/strict';

import {CliError} from '../src/errors.ts';
import {parseCliArgs} from '../src/parser.ts';

test('parseCliArgs parses scoped list commands and repeated params', () => {
  const parsed = parseCliArgs([
    'stories',
    'list',
    '--product',
    '3',
    '--page',
    '2',
    '--limit',
    '20',
    '--param',
    'status=unclosed',
    '--param',
    'assignedTo=admin',
    '--pretty',
  ]);

  assert.equal(parsed.kind, 'list');
  assert.equal(parsed.resource, 'stories');
  assert.equal(parsed.flags.product, 3);
  assert.equal(parsed.flags.page, 2);
  assert.equal(parsed.flags.limit, 20);
  assert.deepEqual(parsed.flags.params, {status: 'unclosed', assignedTo: 'admin'});
  assert.equal(parsed.flags.pretty, true);
});

test('parseCliArgs parses request body and method options', () => {
  const parsed = parseCliArgs(['request', '/products/1/stories', '--method', 'POST', '--body', '{"name":"x"}']);
  assert.equal(parsed.kind, 'request');
  assert.equal(parsed.path, '/products/1/stories');
  assert.equal(parsed.flags.method, 'POST');
  assert.equal(parsed.flags.body, '{"name":"x"}');
});

test('parseCliArgs rejects malformed param values', () => {
  assert.throws(() => parseCliArgs(['products', 'list', '--param', 'broken']), (error: unknown) => {
    assert.ok(error instanceof CliError);
    assert.equal(error.code, 'INVALID_ARGUMENT');
    return true;
  });
});
