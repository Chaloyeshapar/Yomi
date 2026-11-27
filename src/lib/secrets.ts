import * as SecureStore from 'expo-secure-store';

import { connectionStore } from './store';
import { authHeaders } from './webdav';

export const passwordKey = (id: string) => `yomi.dav.${id}`;

/** Credentials for a URL on one of the saved WebDAV servers. */
export async function headersFor(uri: string): Promise<Record<string, string> | undefined> {
  // Match on the whole origin so a password never travels to another host.
  const connection = connectionStore.get().find((c) => uri.startsWith(`${c.url.split('/').slice(0, 3).join('/')}/`));
  if (!connection) return undefined;
  return authHeaders(connection.username, (await SecureStore.getItemAsync(passwordKey(connection.id))) ?? '');
}

/** R2 credentials are stored separately from the public connection metadata. */
export const r2AccessKeyKey = (id: string) => `yomi.r2.${id}.access`;
export const r2SecretKeyKey = (id: string) => `yomi.r2.${id}.secret`;
