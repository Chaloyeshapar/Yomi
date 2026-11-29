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

test('the dynamic Expo config publishes the freshly sealed R2 payload in the OTA config', () => {
  const createAppConfig = require('../app.config.js') as (input: { config: Record<string, unknown> }) => Record<string, any>;
  const names = ['R2PASS', 'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const values = {
    R2PASS: 'ota-rotation-test-password',
    R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
    R2_BUCKET: 'yomi-shared',
    R2_ACCESS_KEY_ID: 'test-access-key-id',
    R2_SECRET_ACCESS_KEY: 'test-secret-access-key',
  };

  try {
    Object.assign(process.env, values);
    const config = createAppConfig({
      config: {
        version: '1.3.0',
        extra: { eas: { projectId: '34a1ae09-fae8-4093-82db-b4440c0393cc' }, retained: true },
      },
    });

    assert.equal(config.runtimeVersion.policy, 'appVersion');
    assert.equal(config.updates.url, 'https://u.expo.dev/34a1ae09-fae8-4093-82db-b4440c0393cc');
    assert.equal(config.updates.checkAutomatically, 'ON_LOAD');
    assert.equal(config.extra.retained, true);
    assert.ok(config.extra.builtinR2.data);
    assert.equal(JSON.stringify(config.extra.builtinR2).includes(values.R2PASS), false);
    assert.equal(JSON.stringify(config.extra.builtinR2).includes(values.R2_SECRET_ACCESS_KEY), false);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
