/// <reference types="node" />
import assert from 'node:assert/strict';
import { createDecipheriv, pbkdf2Sync, webcrypto } from 'node:crypto';
import { test } from 'node:test';

import { pbkdf2Sha256 } from '../src/lib/r2-crypto';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { sealR2, sealR2FromEnv } = require('../scripts/seal-r2');

const credentials = { accountId: 'a'.repeat(32), bucket: 'demo', accessKeyId: 'id', secretAccessKey: 'secret' };
const env = { R2PASS: '1234567890123456', R2_ACCOUNT_ID: credentials.accountId, R2_BUCKET: 'demo', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret' };

test('the in-app key derivation matches the build-time one', async () => {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const mine = await pbkdf2Sha256('48151623', salt, 1200);
  assert.deepEqual(Buffer.from(mine), pbkdf2Sync('48151623', salt, 1200, 32, 'sha256'));
});

test('shared credentials open with the password only, in the layout the app reads', async () => {
  const blob = sealR2(credentials, env.R2PASS);
  const data = Buffer.from(blob.data, 'base64');
  assert.ok(!JSON.stringify(blob).includes('secret'));
  const open = async (password: string) => {
    const key = await pbkdf2Sha256(password, Buffer.from(blob.salt, 'hex'), blob.iterations);
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(-16));
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString('utf8'));
  };
  assert.deepEqual(await open(env.R2PASS), credentials);
  await assert.rejects(open('0000'));
});

test('a build without every variable has no shared storage', (t) => {
  t.mock.method(console, 'warn', () => {});
  assert.equal(sealR2FromEnv({}), null);
  assert.equal(sealR2FromEnv({ ...env, R2PASS: '' }), null);
  assert.equal(sealR2FromEnv({ ...env, R2_SECRET_ACCESS_KEY: undefined }), null);
  assert.ok(sealR2FromEnv(env));
});
