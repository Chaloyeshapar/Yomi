/** Shared R2 storage, authenticated by the Render bot. No bucket keys live in the app. */
import Constants from 'expo-constants';
import { fetch as streamingFetch } from 'expo/fetch';

import { naturalCompare } from './format';
import * as SecureStore from 'expo-secure-store';

import { BUILTIN_R2_ID, videosWithPosters, type R2ListPage, type R2ListedObject } from './r2-utils';
import type { R2Connection } from './types';
import { r2AccessKeyKey, r2SecretKeyKey } from './secrets';
import { r2Store } from './store';

type UnlockResponse = { accessToken: string; expiresIn: number };
type SharedListPage = R2ListPage & { nextContinuationToken?: string | null };
type ApiError = { error?: string };
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 2;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function baseUrl(): string {
  const value = Constants.expoConfig?.extra?.sharedDriveBaseUrl;
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
}

let session: { token: string; expiresAt: number } | null = null;
export const hasSharedDrive = () => !!baseUrl();
export function lockSharedDrive() { session = null; }

/** Remove credentials saved by older builds that unlocked the shared bucket locally. */
export async function forgetLegacySharedR2Credentials(): Promise<void> {
  r2Store.set((list) => list.filter((item) => item.id !== BUILTIN_R2_ID));
  await Promise.all([
    SecureStore.deleteItemAsync(r2AccessKeyKey(BUILTIN_R2_ID)).catch(() => {}),
    SecureStore.deleteItemAsync(r2SecretKeyKey(BUILTIN_R2_ID)).catch(() => {}),
  ]);
}

export function sharedDriveIsUnlocked(): boolean {
  if (!session || session.expiresAt <= Date.now()) { session = null; return false; }
  return true;
}

function authorization(): Record<string, string> {
  if (!sharedDriveIsUnlocked() || !session) throw new Error('Enter the shared-drive password to continue.');
  return { Authorization: 'Bearer ' + session.token };
}

async function requestJson<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
  const rootUrl = baseUrl();
  if (!rootUrl) throw new Error('Shared storage is not configured. Set BASE_URL in the Expo environment.');
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(rootUrl + endpoint, {
        ...init,
        headers: { Accept: 'application/json', ...((init.headers || {}) as Record<string, string>) },
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timeout);
      if (attempt < MAX_RETRIES) { await delay(600 * (attempt + 1)); continue; }
      const timedOut = error instanceof Error && error.name === 'AbortError';
      throw new Error(timedOut ? 'The shared-drive server took too long to answer. Check your connection and try again.' : 'Could not reach the shared-drive server. Check your internet connection and try again.');
    }
    if (response.status >= 500 && attempt < MAX_RETRIES) {
      await response.body?.cancel().catch(() => {});
      clearTimeout(timeout);
      await delay(600 * (attempt + 1));
      continue;
    }
    const payload = await response.json().catch(() => null) as (T & ApiError) | null;
    clearTimeout(timeout);
    if (controller.signal.aborted) throw new Error('The shared-drive server took too long to answer. Check your connection and try again.');
    if (response.status === 401) lockSharedDrive();
    if (!response.ok) throw new Error(payload?.error || 'Shared-drive request failed (HTTP ' + response.status + ').');
    if (!payload) throw new Error('The shared-drive server returned an invalid response.');
    return payload as T;
  }
  throw new Error('Could not reach the shared-drive server. Check your internet connection and try again.');
}

/** Ask Render to validate the password. Only a short-lived opaque token returns to the app. */
export async function unlockSharedDrive(password: string): Promise<void> {
  lockSharedDrive();
  const result = await requestJson<UnlockResponse>('/api/shared-drive/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: password.trim() }),
  });
  if (!result.accessToken || !Number.isFinite(result.expiresIn) || result.expiresIn <= 0) throw new Error('The shared-drive server returned an invalid session.');
  session = { token: result.accessToken, expiresAt: Date.now() + Math.max(30, result.expiresIn - 15) * 1000 };
}

/** List the password-protected shared drive through the Render API. */
export async function listSharedR2Videos(): Promise<R2ListedObject[]> {
  const objects: R2ListedObject[] = [];
  let continuationToken: string | undefined;
  let pageCount = 0;
  do {
    if (++pageCount > 10000) throw new Error('The shared-drive listing is unexpectedly large. Narrow the bucket contents and try again.');
    const page = await listSharedDrivePage(continuationToken);
    objects.push(...page.objects);
    if (!page.isTruncated) break;
    if (!page.nextContinuationToken || page.nextContinuationToken === continuationToken) throw new Error('The shared-drive listing is incomplete. Refresh and try again.');
    continuationToken = page.nextContinuationToken;
  } while (true);
  return videosWithPosters(objects).sort((a, b) => naturalCompare(a.key, b.key));
}

// One object for the app's life: screens reload their list whenever the storage object changes.
const SHARED: R2Connection = { id: BUILTIN_R2_ID, name: 'Shared storage', accountId: '', bucket: 'Shared drive' };

export function sharedDriveStorage(): R2Connection | null {
  return sharedDriveIsUnlocked() ? SHARED : null;
}

export async function listSharedDrivePage(continuationToken?: string): Promise<SharedListPage> {
  const query = continuationToken ? '?continuationToken=' + encodeURIComponent(continuationToken) : '';
  return requestJson<SharedListPage>('/api/shared-drive/list' + query, { method: 'GET', headers: authorization() });
}

/** Protected stream URL plus in-memory bearer header; Render checks every request/range. */
export function getSharedDriveStreamSource(key: string): { url: string; headers: Record<string, string> } {
  const encodedKey = key.split('/').map((part) => encodeURIComponent(part)).join('/');
  return { url: baseUrl() + '/api/shared-drive/stream/' + encodedKey, headers: authorization() };
}

/**
 * A failed native download only reports the status number. Asks for the first byte of the
 * same file, so the server's own explanation can be shown.
 */
export async function explainSharedDriveFailure(url: string, headers: Record<string, string> = {}): Promise<string> {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await streamingFetch(url, { headers: { ...headers, Range: 'bytes=0-0' }, signal: abort.signal });
    if (response.ok) return 'The server sends the first byte of this file, but failed on the download. Check the Render logs.';
    const text = (await response.text()).trim();
    let detail = text;
    try {
      detail = (JSON.parse(text) as ApiError).error ?? text;
    } catch {
      // Not JSON: show the text itself, unless it is a whole error page.
      if (text.startsWith('<')) detail = '';
    }
    return detail ? `Server says: ${detail.slice(0, 200)}` : 'The server gave no reason. Check the Render logs.';
  } catch {
    return 'The server could not be reached for details. Check the Render logs.';
  } finally {
    clearTimeout(timeout);
    // Stops the rest of the file from arriving if the range was ignored.
    abort.abort();
  }
}
