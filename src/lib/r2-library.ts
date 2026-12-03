/** Saved R2 storages, their offline downloads, and the actions that keep both in step. */
import { File } from 'expo-file-system';
import { Asset } from 'expo-media-library';
import * as LegacyMediaLibrary from 'expo-media-library/legacy';
import * as SecureStore from 'expo-secure-store';

import { deleteR2Object, renameR2Object, type R2Credentials } from './r2';
import { baseName, BUILTIN_R2_ID, r2Uri, renamedKey, type R2ListedObject } from './r2-utils';
import { r2AccessKeyKey, r2SecretKeyKey } from './secrets';
import { sharedDriveCredentials } from './shared-drive';
import { locationOf, removeFromSdGallery, sdCard } from './storage';
import { forgetHistory, r2DownloadsStore, r2Store, renameItem } from './store';
import type { R2Download } from './types';

export async function r2Credentials(storageId: string): Promise<R2Credentials> {
  if (storageId === BUILTIN_R2_ID) {
    return sharedDriveCredentials();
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

/** Removes the offline copy. Returns false when a Gallery copy could not be removed. */
export async function removeDownload(download: R2Download): Promise<boolean> {
  // Forgetting it now would strand the file on the card.
  if (locationOf(download.uri) === 'sd' && !sdCard()) throw new Error('Insert the SD card to delete this video.');
  let galleryRemoved = true;
  if (download.galleryAssetId) {
    try {
      // Asset ids from Asset.create are content:// addresses, which only the new API can delete.
      if (locationOf(download.uri) === 'sd') galleryRemoved = removeFromSdGallery(download.galleryAssetId);
      else if (download.galleryAssetId.startsWith('content:')) await new Asset(download.galleryAssetId).delete();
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
