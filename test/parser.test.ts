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

test('parseCliArgs parses json and format flags', () => {
  const parsed = parseCliArgs(['products', 'list', '--json', '--format', 'json']);
  assert.equal(parsed.kind, 'list');
  assert.equal(parsed.flags.json, true);
  assert.equal(parsed.flags.format, 'json');
});

test('parseCliArgs keeps query params for whoami', () => {
  const parsed = parseCliArgs(['whoami', '--param', 'fields=task']);
  assert.equal(parsed.kind, 'whoami');
  assert.deepEqual(parsed.flags.params, {fields: 'task'});
});

test('parseCliArgs parses request body and method options', () => {
  const parsed = parseCliArgs(['request', '/products/1/stories', '--method', 'POST', '--body', '{"name":"x"}']);
  assert.equal(parsed.kind, 'request');
  assert.equal(parsed.path, '/products/1/stories');
  assert.equal(parsed.flags.method, 'POST');
  assert.equal(parsed.flags.body, '{"name":"x"}');
});

test('parseCliArgs rejects conflicting output flags', () => {
  for (const argv of [
    ['products', 'list', '--json', '--format', 'text'],
    ['products', 'list', '--pretty', '--format', 'table'],
    ['products', 'list', '--raw', '--format', 'table'],
  ]) {
    assert.throws(() => parseCliArgs(argv), (error: unknown) => {
      assert.ok(error instanceof CliError);
      assert.equal(error.code, 'INVALID_ARGUMENT');
      return true;
    });
  }
});

test('parseCliArgs rejects malformed param values', () => {
  assert.throws(() => parseCliArgs(['products', 'list', '--param', 'broken']), (error: unknown) => {
    assert.ok(error instanceof CliError);
    assert.equal(error.code, 'INVALID_ARGUMENT');
    return true;
  });
});
