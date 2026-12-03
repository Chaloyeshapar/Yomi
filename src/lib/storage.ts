/** Where downloads are kept: inside the phone or on the SD card. */
import { requireOptionalNativeModule } from 'expo';
import { Directory, Paths } from 'expo-file-system';

import { prefsStore } from './store';

export type StorageLocation = 'internal' | 'sd';

type Volume = { downloads: string; free: number };

// Android only. Elsewhere, and in builds without the module, there is no SD card.
const native = requireOptionalNativeModule<{
  removableVolumes(): Volume[];
  addToSdGallery(fileUri: string, name: string): Promise<string>;
  removeFromSdGallery(uri: string): boolean;
}>('YomiStorage');

export const storageModuleAvailable = () => !!native;

export function sdCard(): Volume | null {
  try {
    return native?.removableVolumes()[0] ?? null;
  } catch {
    return null;
  }
}

export const chosenLocation = (): StorageLocation => (prefsStore.get().storageLocation === 'sd' ? 'sd' : 'internal');

export const locationName = (location: StorageLocation) => (location === 'sd' ? 'SD card' : 'Internal storage');

/** Which storage a saved file is on. */
export const locationOf = (uri: string): StorageLocation =>
  uri.startsWith(Paths.document.uri) ? 'internal' : 'sd';

export const freeSpace = (location: StorageLocation) => (location === 'sd' ? (sdCard()?.free ?? 0) : Paths.availableDiskSpace);

export function downloadDirectory(location = chosenLocation()): Directory {
  if (location === 'internal') return new Directory(Paths.document, 'r2-downloads');
  const card = sdCard();
  // Never fall back to the phone silently: that would fill the storage the user chose to spare.
  if (!card) throw new Error('The SD card is not available. Insert it, or choose Internal storage in Settings → Network & downloads.');
  return new Directory(card.downloads);
}

/** Every storage that is present now, for clean-up. */
export const presentLocations = (): StorageLocation[] => (sdCard() ? ['internal', 'sd'] : ['internal']);

/** Lists a video on the SD card in the Gallery. Resolves to the Gallery address. */
export function addToSdGallery(fileUri: string, name: string): Promise<string> {
  if (!native) return Promise.reject(new Error('This build cannot add to the SD card Gallery.'));
  return native.addToSdGallery(fileUri, name);
}

export const removeFromSdGallery = (uri: string): boolean => {
  try {
    return native?.removeFromSdGallery(uri) ?? false;
  } catch {
    return false;
  }
};
