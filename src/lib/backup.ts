import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { defaultPrefs, playlistStore, prefsStore, setPrefs, type Prefs } from './store';

export async function exportBackup() {
  const file = new File(Paths.cache, 'yomi-backup.json');
  file.create({ overwrite: true });
  file.write(JSON.stringify({ app: 'yomi', prefs: prefsStore.get(), playlists: playlistStore.get() }, null, 2));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
}

/** Keeps only known settings whose type matches the default. */
export function validPrefs(input: unknown): Partial<Prefs> {
  if (!input || typeof input !== 'object') return {};
  return Object.fromEntries(
    Object.entries(input).filter(([key, value]) => {
      const fallback = defaultPrefs[key as keyof Prefs];
      if (fallback === undefined || typeof value !== typeof fallback || Array.isArray(value) !== Array.isArray(fallback)) return false;
      // Lists and maps hold strings only.
      return typeof value !== 'object' || (value !== null && Object.values(value as object).every((v) => typeof v === 'string'));
    }),
  );
}

export async function importBackup(): Promise<boolean> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain'], copyToCacheDirectory: true });
  if (result.canceled) return false;
  const data = JSON.parse(await new File(result.assets[0].uri).text());
  if (data?.app !== 'yomi') throw new Error('This is not a Yomi backup.');
  setPrefs(validPrefs(data.prefs));
  if (Array.isArray(data.playlists)) {
    playlistStore.set(
      data.playlists.filter((p: any) => typeof p?.id === 'string' && typeof p?.name === 'string' && Array.isArray(p?.items)),
    );
  }
  return true;
}
