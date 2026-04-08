import test from 'node:test';
import assert from 'node:assert/strict';

import {normalizeGetEnvelope, normalizeListEnvelope} from '../src/normalize.ts';

test('normalizeListEnvelope extracts list metadata from standard response', () => {
  const normalized = normalizeListEnvelope(
    'products',
    {
      page: 3,
      total: 42,
      limit: 10,
      products: [{id: 1}],
    },
    null
  );

  assert.deepEqual(normalized, {
    ok: true,
    resource: 'products',
    scope: null,
    page: 3,
    total: 42,
    limit: 10,
    items: [{id: 1}],
  });
});

test('normalizeGetEnvelope wraps detail responses', () => {
  assert.deepEqual(normalizeGetEnvelope('tasks', 8, {id: 8, name: 'Task'}), {
    ok: true,
    resource: 'tasks',
    id: 8,
    item: {id: 8, name: 'Task'},
  });
});
