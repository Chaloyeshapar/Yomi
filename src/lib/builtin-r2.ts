/** The shared R2 storage that ships with the app, locked behind the R2PASS password. */
import Constants from 'expo-constants';
import { AESEncryptionKey, AESSealedData, aesDecryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { testR2Connection, type R2Credentials } from './r2';
import { bytesToHex, pbkdf2Sha256 } from './r2-crypto';
import { BUILTIN_R2_ID } from './r2-utils';
import { r2AccessKeyKey, r2SecretKeyKey } from './secrets';
import { r2Store } from './store';

type Sealed = { salt: string; iterations: number; data: string };

const sealed = (): Sealed | null => {
  const blob = Constants.expoConfig?.extra?.builtinR2 as Partial<Sealed> | undefined;
  return blob?.data && blob.salt && blob.iterations ? (blob as Sealed) : null;
};

export const hasBuiltinR2 = () => !!sealed();

async function open(password: string): Promise<R2Credentials> {
  const blob = sealed();
  if (!blob) throw new Error('This build has no shared storage.');
  const salt = Uint8Array.from(blob.salt.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  const key = await AESEncryptionKey.import(bytesToHex(await pbkdf2Sha256(password, salt, blob.iterations)), 'hex');
  try {
    const plain = (await aesDecryptAsync(AESSealedData.fromCombined(blob.data), key, { output: 'base64' })) as string;
    return JSON.parse(atob(plain)) as R2Credentials;
  } catch {
    throw new Error('Wrong password.');
  }
}

/** Checks the password, then saves the storage like any other R2 connection. */
export async function unlockBuiltinR2(password: string): Promise<void> {
  const credentials = await open(password.trim());
  await testR2Connection(credentials);
  await SecureStore.setItemAsync(r2AccessKeyKey(BUILTIN_R2_ID), credentials.accessKeyId);
  await SecureStore.setItemAsync(r2SecretKeyKey(BUILTIN_R2_ID), credentials.secretAccessKey);
  const storage = { id: BUILTIN_R2_ID, name: 'Shared storage', accountId: credentials.accountId, bucket: credentials.bucket };
  r2Store.set((list) => [storage, ...list.filter((item) => item.id !== BUILTIN_R2_ID)]);
}
