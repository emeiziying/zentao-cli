#!/usr/bin/env node

import {runCli} from './runtime.ts';
import {normalizeError} from './errors.ts';
import {writeError} from './output.ts';

const argv = process.argv.slice(2);

try {
  const exitCode = await runCli(argv);
  process.exitCode = exitCode;
} catch (error) {
  const normalized = normalizeError(error);
  const pretty = argv.includes('--pretty');
  writeError(process.stderr, normalized, pretty);
  process.exitCode = normalized.exitCode;
}
