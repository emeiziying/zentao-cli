import test from 'node:test';
import assert from 'node:assert/strict';

import {CliError} from '../src/errors.ts';
import {MacOsKeychain} from '../src/keychain.ts';

test('MacOsKeychain uses expected security commands', async () => {
  const calls: string[][] = [];
  const keychain = new MacOsKeychain({
    platform: 'darwin',
    exec: async (_file, args) => {
      calls.push(args);
      if (args[0] === 'find-generic-password') return {stdout: 'secret-token\n', stderr: ''};
      return {stdout: '', stderr: ''};
    },
  });

  await keychain.setPassword('https://zentao.example.com', 'admin', 'pw');
  const token = await keychain.getToken('https://zentao.example.com', 'admin');

  assert.equal(token, 'secret-token');
  assert.deepEqual(calls[0], [
    'add-generic-password',
    '-a',
    'https://zentao.example.com#admin',
    '-s',
    'zentao-cli.password',
    '-w',
    'pw',
    '-U',
  ]);
  assert.deepEqual(calls[1], [
    'find-generic-password',
    '-a',
    'https://zentao.example.com#admin',
    '-s',
    'zentao-cli.token',
    '-w',
  ]);
});

test('MacOsKeychain rejects non-darwin platforms', async () => {
  const keychain = new MacOsKeychain({platform: 'linux'});
  await assert.rejects(
    () => keychain.getPassword('https://zentao.example.com', 'admin'),
    (error: unknown) => {
      assert.ok(error instanceof CliError);
      assert.equal(error.code, 'UNSUPPORTED_PLATFORM');
      return true;
    }
  );
});
