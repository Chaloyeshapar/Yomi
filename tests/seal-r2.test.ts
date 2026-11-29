/// <reference types="node" />
import assert from 'node:assert/strict';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { test } from 'node:test';

const { sealR2FromEnv } = require('../scripts/seal-r2.js');

type Sealed = { salt: string; iterations: number; data: string };

function decrypt(blob: Sealed, password: string) {
  const packed = Buffer.from(blob.data, 'base64');
  const iv = packed.subarray(0, 12);
  const ciphertext = packed.subarray(12, packed.length - 16);
  const authTag = packed.subarray(packed.length - 16);
  const key = pbkdf2Sync(password, Buffer.from(blob.salt, 'hex'), blob.iterations, 32, 'sha256');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext);
}

test('changing only R2PASS re-encrypts the same shared R2 credentials for OTA', () => {
  const credentials = {
    accountId: '0123456789abcdef0123456789abcdef',
    bucket: 'yomi-shared',
    accessKeyId: 'test-access-key-id',
    secretAccessKey: 'test-secret-access-key',
  };
  const baseEnv = {
    R2_ACCOUNT_ID: credentials.accountId,
    R2_BUCKET: credentials.bucket,
    R2_ACCESS_KEY_ID: credentials.accessKeyId,
    R2_SECRET_ACCESS_KEY: credentials.secretAccessKey,
  };

  const oldPassword = 'old-shared-pass-2026';
  const newPassword = 'new-shared-pass-2027';
  const oldConfig = sealR2FromEnv({ ...baseEnv, R2PASS: oldPassword }) as Sealed;
  const rotatedConfig = sealR2FromEnv({ ...baseEnv, R2PASS: newPassword }) as Sealed;

  assert.ok(oldConfig?.data);
  assert.ok(rotatedConfig?.data);
  assert.notDeepEqual(rotatedConfig, oldConfig);
  assert.deepEqual(decrypt(oldConfig, oldPassword), credentials);
  assert.deepEqual(decrypt(rotatedConfig, newPassword), credentials);
  assert.throws(() => decrypt(rotatedConfig, oldPassword));
  assert.equal(JSON.stringify(rotatedConfig).includes(newPassword), false);
  assert.equal(JSON.stringify(rotatedConfig).includes(credentials.secretAccessKey), false);
});
