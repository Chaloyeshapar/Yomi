/** Saved R2 storages, their offline downloads, and the actions that keep both in step. */
import { Directory, File, Paths } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as LegacyMediaLibrary from 'expo-media-library/legacy';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';

import { builtinCredentials } from './builtin-r2';
import { deleteR2Object, presignR2Url, renameR2Object, type R2Credentials } from './r2';
import { baseName, BUILTIN_R2_ID, localFileName, r2Uri, renamedKey, type R2ListedObject } from './r2-utils';
import { r2AccessKeyKey, r2SecretKeyKey } from './secrets';
import { forgetHistory, newId, playbackStore, prefsStore, r2DownloadsStore, r2Store, renameItem } from './store';
import type { R2Connection, R2Download } from './types';

export async function r2Credentials(storageId: string): Promise<R2Credentials> {
  if (storageId === BUILTIN_R2_ID) {
    const credentials = builtinCredentials();
    if (!credentials) throw new Error('Open Shared storage and enter the password to play this.');
    return credentials;
  }
  const storage = r2Store.get().find((item) => item.id === storageId);
  if (!storage) throw new Error('This R2 storage was removed from Yomi.');
  // Keys restored from another phone's backup cannot be decrypted.
  const [accessKeyId, secretAccessKey] = await Promise.all(
    [r2AccessKeyKey(storageId), r2SecretKeyKey(storageId)].map((name) => SecureStore.getItemAsync(name).catch(() => null)),
  );
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('R2 credentials are missing from secure storage. Remove this connection and add it again.');
  }
  return { accountId: storage.accountId, bucket: storage.bucket, accessKeyId, secretAccessKey };
}

const onPhone = (download: R2Download) => {
  try {
    return new File(download.uri).exists;
  } catch {
    return false;
  }
};

/**
 * The offline copy of an object. Pass the size R2 reports now, when known: a file replaced
 * or renamed outside Yomi keeps its name but must not play the old copy.
 */
export const findDownload = (storageId: string, key: string, size?: number) =>
  r2DownloadsStore.get().find(
    (item) => item.storageId === storageId && item.key === key && (size === undefined || item.size === size) && onPhone(item),
  );

/* Downloads in progress. They carry on when the screen that started them is closed. */

export type ActiveDownload = { uri: string; name: string; percent: number; saving: boolean };

let active: ActiveDownload[] = [];
const cancels = new Map<string, () => void>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function setActive(uri: string, value: ActiveDownload | null) {
  const others = active.filter((item) => item.uri !== uri);
  active = value ? [...others, value] : others;
  listeners.forEach((listener) => listener());
}

export const useActiveDownloads = () => useSyncExternalStore(subscribe, () => active);
export const cancelDownload = (uri: string) => cancels.get(uri)?.();

const downloadRoot = () => new Directory(Paths.document, 'r2-downloads');
// Native errors can quote the signed link, which should not end up on screen or in screenshots.
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/https:\/\/\S+/g, 'R2');

export async function downloadVideo(storage: R2Connection, object: R2ListedObject) {
  const uri = r2Uri(storage.id, object.key);
  if (cancels.has(uri)) return;
  const name = baseName(object.key);
  let cancelled = false;
  let stopTask = () => {};
  let part: File | null = null;
  // The native promise may never settle after a cancel, so cancelling has its own.
  const aborted = new Promise<never>((_, reject) => {
    cancels.set(uri, () => {
      cancelled = true;
      stopTask();
      reject(new Error('cancelled'));
    });
  });
  aborted.catch(() => {});
  let state: ActiveDownload = { uri, name, percent: 0, saving: false };
  setActive(uri, state);

  try {
    // The gallery copy needs room for the video twice.
    const toGallery = prefsStore.get().r2DownloadsToGallery;
    if (Paths.availableDiskSpace < object.size * (toGallery ? 2 : 1) + 50_000_000) {
      throw new Error('There is not enough free space on this phone.');
    }
    const credentials = await r2Credentials(storage.id);
    const directory = downloadRoot();
    directory.create({ idempotent: true, intermediates: true });
    const id = newId();
    const fileName = `${id}-${localFileName(object.key)}`;
    part = new File(directory, `${fileName}.part`);
    if (cancelled) return;

    const task = File.createDownloadTask(presignR2Url(credentials, object.key), part, {
      onProgress: ({ bytesWritten, totalBytes }) => {
        const total = totalBytes > 0 ? totalBytes : object.size;
        const percent = total > 0 ? Math.min(100, Math.floor((bytesWritten / total) * 100)) : 0;
        if (cancelled || percent === state.percent) return;
        state = { ...state, percent };
        setActive(uri, state);
      },
    });
    stopTask = () => task.cancel();
    await Promise.race([task.downloadAsync(), aborted]);
    stopTask = () => {};
    if (!part.exists || part.size !== object.size) throw new Error('The download is incomplete. Try again.');
    part.rename(fileName);
    const file = new File(directory, fileName);
    part = file;

    setActive(uri, { ...state, percent: 100, saving: true });
    let galleryAssetId: string | undefined;
    if (toGallery) {
      try {
        const permission = await requestPermissionsAsync(true, ['video']);
        if (!permission.granted) throw new Error('Gallery permission was not granted.');
        galleryAssetId = (await Asset.create(file.uri)).id;
      } catch (error) {
        Alert.alert('Saved only in Yomi', `"${name}" is available offline, but was not added to the Gallery. ${reason(error)}`);
      }
    }
    // The storage may have been removed meanwhile; the file is still worth keeping.
    const download: R2Download = {
      id, storageId: storage.id, storageName: storage.name, key: object.key, name,
      uri: file.uri, size: object.size, downloadedAt: Date.now(), galleryAssetId,
    };
    const replaced = (item: R2Download) => item.storageId === storage.id && item.key === object.key;
    for (const old of r2DownloadsStore.get().filter(replaced)) {
      try {
        const oldFile = new File(old.uri);
        if (oldFile.exists) oldFile.delete();
      } catch {
        // An orphaned file only costs space.
      }
    }
    r2DownloadsStore.set((list) => [download, ...list.filter((item) => !replaced(item))]);
    part = null;
  } catch (error) {
    if (!cancelled) Alert.alert(`Could not download "${name}"`, reason(error));
  } finally {
    try {
      if (part?.exists) part.delete();
    } catch {
      // Cleared on the next start.
    }
    cancels.delete(uri);
    setActive(uri, null);
  }
}

/** Start-up housekeeping, run once the stores are loaded. */
export function tidyDownloads() {
  // Earlier builds remembered progress under the file's path rather than its r2:// address.
  for (const download of r2DownloadsStore.get()) {
    if (playbackStore.get()[download.uri]) renameItem(download.uri, r2Uri(download.storageId, download.key), download.name);
  }
  // Delete half-finished files left behind when the app was closed during a download.
  try {
    if (!downloadRoot().exists) return;
    for (const entry of downloadRoot().list()) {
      if (entry instanceof File && entry.name.endsWith('.part')) entry.delete();
    }
  } catch {
    // Clean-up is best effort.
  }
}

/** Removes the offline copy. Returns false when a Gallery copy could not be removed. */
export async function removeDownload(download: R2Download): Promise<boolean> {
  let galleryRemoved = true;
  if (download.galleryAssetId) {
    try {
      // Asset ids from Asset.create are content:// addresses, which only the new API can delete.
      if (download.galleryAssetId.startsWith('content:')) await new Asset(download.galleryAssetId).delete();
      else galleryRemoved = await LegacyMediaLibrary.deleteAssetsAsync([download.galleryAssetId]);
    } catch {
      galleryRemoved = false;
    }
  }
  const file = new File(download.uri);
  if (file.exists) file.delete();
  r2DownloadsStore.set((list) => list.filter((item) => item.id !== download.id));
  // Older history entries point straight at the file that is now gone.
  const kept = download.storageId === BUILTIN_R2_ID || r2Store.get().some((storage) => storage.id === download.storageId);
  const gone = kept ? null : r2Uri(download.storageId, download.key);
  forgetHistory((uri) => uri === download.uri || uri === gone);
  return galleryRemoved;
}

/** Nothing in the shared storage can be deleted or renamed from the app. */
function assertWritable(storageId: string) {
  if (storageId === BUILTIN_R2_ID) throw new Error('Shared storage is read-only.');
}

export async function deleteVideo(storageId: string, key: string) {
  assertWritable(storageId);
  await deleteR2Object(await r2Credentials(storageId), key);
  // A downloaded copy stays playable, so its history stays too.
  if (!findDownload(storageId, key)) forgetHistory((uri) => uri === r2Uri(storageId, key));
}

export async function renameVideo(storageId: string, object: R2ListedObject, enteredName: string) {
  assertWritable(storageId);
  const next = renamedKey(object.key, enteredName);
  if (next === object.key) return;
  await renameR2Object(await r2Credentials(storageId), object.key, next, object.size);
  r2DownloadsStore.set((list) =>
    list.map((item) => (item.storageId === storageId && item.key === object.key ? { ...item, key: next, name: baseName(next) } : item)),
  );
  renameItem(r2Uri(storageId, object.key), r2Uri(storageId, next), baseName(next));
}

export async function removeStorage(storageId: string) {
  await Promise.all([r2AccessKeyKey(storageId), r2SecretKeyKey(storageId)].map((name) => SecureStore.deleteItemAsync(name)));
  r2Store.set((list) => list.filter((item) => item.id !== storageId));
  const kept = new Set(r2DownloadsStore.get().map((item) => r2Uri(item.storageId, item.key)));
  forgetHistory((uri) => uri.startsWith(`r2://${storageId}/`) && !kept.has(uri));
}
