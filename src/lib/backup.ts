import { AESSealedData, AESEncryptionKey, aesDecryptAsync } from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';

import {
  connectionStore, defaultPrefs, historyStore, playbackStore, playlistStore, prefsStore, r2Store,
  searchStore, type Prefs,
} from './store';
import { passwordKey, r2AccessKeyKey, r2SecretKeyKey } from './secrets';
import { BUILTIN_R2_ID, parseAccountId } from './r2-utils';
import type { Connection, HistoryEntry, PlaybackState, PlayItem, Playlist, R2Connection } from './types';

type WebDavSecret = { id: string; password: string };
type R2Secret = { id: string; accessKeyId: string; secretAccessKey: string };

type BackupPayload = {
  prefs: Prefs;
  playlists: Playlist[];
  playback: Record<string, PlaybackState>;
  history: HistoryEntry[];
  searches: string[];
  connections: Connection[];
  r2Connections: R2Connection[];
  webdavSecrets: WebDavSecret[];
  r2Secrets: R2Secret[];
};

export type PlainBackup = {
  app: 'yomi';
  version: 3;
  createdAt: string;
  data: BackupPayload;
};

/** Made by earlier versions. Still restorable with their recovery key. */
export type EncryptedBackup = {
  app: 'yomi';
  version: 2;
  encryption: 'AES-256-GCM';
  createdAt: string;
  payload: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';
const isValidId = (value: unknown): value is string =>
  isString(value) && value.length > 0 && value.length <= 100 && /^[a-zA-Z0-9_-]+$/.test(value);
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function fromBase64Utf8(value: string): string {
  const binary = atob(value);
  const escaped = Array.from(binary, (character) =>
    `%${character.charCodeAt(0).toString(16).padStart(2, '0')}`,
  ).join('');
  return decodeURIComponent(escaped);
}

function validPlayItem(value: unknown): PlayItem | null {
  if (!isRecord(value) || !isString(value.uri) || !value.uri || !isString(value.title)) return null;
  const item: PlayItem = { uri: value.uri, title: value.title };
  if (isFiniteNumber(value.duration)) item.duration = value.duration;
  if (isFiniteNumber(value.size)) item.size = value.size;
  if (isString(value.subtitleUri)) item.subtitleUri = value.subtitleUri;
  return item;
}

/** Keep only known settings whose shape matches the current defaults. */
export function validPrefs(input: unknown): Partial<Prefs> {
  if (!isRecord(input)) return {};
  return Object.fromEntries(
    Object.entries(input).filter(([key, value]) => {
      const fallback = defaultPrefs[key as keyof Prefs];
      if (fallback === undefined || typeof value !== typeof fallback || Array.isArray(value) !== Array.isArray(fallback)) return false;
      if (Array.isArray(fallback)) return Array.isArray(value) && value.every(isString);
      if (fallback && typeof fallback === 'object') {
        return isRecord(value) && Object.values(value).every(isString);
      }
      return true;
    }),
  ) as Partial<Prefs>;
}

function validPlaylists(input: unknown): Playlist[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((entry): Playlist[] => {
    if (!isRecord(entry) || !isValidId(entry.id) || !isString(entry.name) || !Array.isArray(entry.items)) return [];
    const items = entry.items.map(validPlayItem).filter((item): item is PlayItem => item !== null);
    return [{ id: entry.id, name: entry.name, items }];
  });
}

function validPlayback(input: unknown): Record<string, PlaybackState> {
  if (!isRecord(input)) return {};
  const output: Record<string, PlaybackState> = {};
  for (const [uri, value] of Object.entries(input)) {
    if (!uri || !isRecord(value) || !isFiniteNumber(value.position) ||
      !isFiniteNumber(value.duration) || !isFiniteNumber(value.lastPlayed)) continue;
    const state: PlaybackState = {
      position: value.position,
      duration: value.duration,
      lastPlayed: value.lastPlayed,
    };
    if (isFiniteNumber(value.speed)) state.speed = value.speed;
    if (isString(value.audioId)) state.audioId = value.audioId;
    if (isString(value.subtitle)) state.subtitle = value.subtitle;
    if (isFiniteNumber(value.subtitleDelay)) state.subtitleDelay = value.subtitleDelay;
    if (isRecord(value.externalSubtitle) && isString(value.externalSubtitle.uri) && isString(value.externalSubtitle.name)) {
      state.externalSubtitle = { uri: value.externalSubtitle.uri, name: value.externalSubtitle.name };
    }
    output[uri] = state;
  }
  return output;
}

function validHistory(input: unknown): HistoryEntry[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((entry): HistoryEntry[] => {
    if (!isRecord(entry) || !isFiniteNumber(entry.playedAt)) return [];
    const item = validPlayItem(entry);
    return item ? [{ ...item, playedAt: entry.playedAt }] : [];
  });
}

function validConnections(input: unknown): Connection[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  return input.flatMap((entry): Connection[] => {
    if (!isRecord(entry) || !isValidId(entry.id) || seen.has(entry.id) ||
      !isString(entry.name) || !isString(entry.url) || !/^https?:\/\//i.test(entry.url) ||
      !isString(entry.username)) return [];
    seen.add(entry.id);
    return [{ id: entry.id, name: entry.name, url: entry.url, username: entry.username }];
  });
}

function validR2Connections(input: unknown): R2Connection[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  return input.flatMap((entry): R2Connection[] => {
    if (!isRecord(entry) || !isValidId(entry.id) || seen.has(entry.id) || entry.id === BUILTIN_R2_ID ||
      !isString(entry.name) || !isString(entry.accountId) || !parseAccountId(entry.accountId) ||
      !isString(entry.bucket) || entry.bucket.length < 3 || entry.bucket.length > 63 ||
      !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(entry.bucket) || entry.bucket.includes('..')) return [];
    seen.add(entry.id);
    return [{ id: entry.id, name: entry.name, accountId: parseAccountId(entry.accountId)!, bucket: entry.bucket }];
  });
}

function validSecrets<TRecord extends { id: string }, TSecret extends { id: string }>(
  input: unknown,
  records: TRecord[],
  convert: (entry: Record<string, unknown>) => TSecret | null,
): TSecret[] {
  if (!Array.isArray(input)) throw new Error('The backup is missing connection credentials.');
  const values = input.flatMap((entry): TSecret[] => {
    if (!isRecord(entry)) return [];
    const converted = convert(entry);
    return converted ? [converted] : [];
  });
  const byId = new Map<string, TSecret>(values.map((entry) => [entry.id, entry] as const));
  if (byId.size !== records.length || records.some((record) => !byId.has(record.id))) {
    throw new Error('The backup is missing one or more saved connection credentials.');
  }
  return records.map((record) => byId.get(record.id)!);
}

type BackupPayloadEnvelope = { app: 'yomi'; data: Record<string, unknown> };

function isBackupPayload(input: unknown): input is BackupPayloadEnvelope {
  return isRecord(input) && input.app === 'yomi' && isRecord(input.data);
}

async function createPayload(): Promise<BackupPayload> {
  const connections = connectionStore.get();
  // The shared storage stays out: its keys must never end up in a readable file.
  const r2Connections = r2Store.get().filter((storage) => storage.id !== BUILTIN_R2_ID);

  const webdavSecrets = await Promise.all(connections.map(async (connection) => {
    const password = await SecureStore.getItemAsync(passwordKey(connection.id));
    if (password === null && connection.username) {
      throw new Error(`The password for WebDAV server "${connection.name}" is missing. Reconnect that server before backing up.`);
    }
    return { id: connection.id, password: password ?? '' };
  }));

  const r2Secrets = await Promise.all(r2Connections.map(async (storage) => {
    const [accessKeyId, secretAccessKey] = await Promise.all([
      SecureStore.getItemAsync(r2AccessKeyKey(storage.id)),
      SecureStore.getItemAsync(r2SecretKeyKey(storage.id)),
    ]);
    if (!accessKeyId || !secretAccessKey) {
      throw new Error(`The R2 credentials for "${storage.name}" are missing. Reconnect that storage before backing up.`);
    }
    return { id: storage.id, accessKeyId, secretAccessKey };
  }));

  return {
    prefs: prefsStore.get(),
    playlists: playlistStore.get(),
    playback: playbackStore.get(),
    history: historyStore.get(),
    searches: searchStore.get(),
    connections,
    r2Connections,
    webdavSecrets,
    r2Secrets,
  };
}

/** Export the complete restorable app configuration as a file that needs no key. */
export async function exportBackup(): Promise<string> {
  const data = await createPayload();
  const backup: PlainBackup = { app: 'yomi', version: 3, createdAt: new Date().toISOString(), data };

  const file = new File(Paths.cache, 'yomi-backup.json');
  file.create({ overwrite: true });
  await file.write(JSON.stringify(backup, null, 2));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
  return backupSummary(data);
}

/** What a backup holds, in words, so it is clear everything went in. */
export function backupSummary(data: BackupPayload): string {
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  return [
    `${Object.keys(data.prefs).length} settings`,
    count(data.playlists.length, 'playlist'),
    count(Object.keys(data.playback).length, 'resume position'),
    count(data.history.length, 'history entry', 'history entries'),
    count(data.searches.length, 'search'),
    count(data.connections.length, 'WebDAV server'),
    count(data.r2Connections.length, 'R2 storage'),
  ].join(', ');
}

/** Select and parse a Yomi backup without changing any app data. */
export async function pickBackup(): Promise<unknown | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const data: unknown = JSON.parse(await new File(result.assets[0].uri).text());
  if (!isRecord(data) || data.app !== 'yomi') throw new Error('This is not a Yomi backup.');
  return data;
}

export const isPlainBackup = (input: unknown): input is PlainBackup =>
  isRecord(input) && input.app === 'yomi' && input.version === 3 && isRecord(input.data);

export function isEncryptedBackup(input: unknown): input is EncryptedBackup {
  return isRecord(input) && input.app === 'yomi' && input.version === 2 &&
    input.encryption === 'AES-256-GCM' && isString(input.payload) && input.payload.length > 0;
}

async function restoreLegacyBackup(input: Record<string, unknown>): Promise<void> {
  const previousPrefs = prefsStore.get();
  const previousPlaylists = playlistStore.get();
  try {
    await prefsStore.replace({ ...defaultPrefs, ...validPrefs(input.prefs) });
    await playlistStore.replace(validPlaylists(input.playlists));
  } catch (error) {
    await Promise.all([
      prefsStore.replace(previousPrefs).catch(() => {}),
      playlistStore.replace(previousPlaylists).catch(() => {}),
    ]);
    throw error;
  }
}

async function restoreFullBackup(input: unknown): Promise<void> {
  if (!isBackupPayload(input)) throw new Error('The backup contents are incomplete or damaged.');
  const data = input.data;
  if (
    !isRecord(data.prefs) || !isRecord(data.playback) ||
    !Array.isArray(data.playlists) || !Array.isArray(data.history) ||
    !Array.isArray(data.searches) || !Array.isArray(data.connections) ||
    !Array.isArray(data.r2Connections) || !Array.isArray(data.webdavSecrets) ||
    !Array.isArray(data.r2Secrets)
  ) {
    throw new Error('The backup is missing required app data or connection credentials.');
  }
  const connections = validConnections(data.connections);
  const r2Connections = validR2Connections(data.r2Connections);
  const webdavSecrets = validSecrets(
    data.webdavSecrets,
    connections,
    (entry) => isValidId(entry.id) && isString(entry.password) ? { id: entry.id, password: entry.password } : null,
  );
  const r2Secrets = validSecrets(
    data.r2Secrets,
    r2Connections,
    (entry) => isValidId(entry.id) && isString(entry.accessKeyId) && !!entry.accessKeyId &&
      isString(entry.secretAccessKey) && !!entry.secretAccessKey
      ? { id: entry.id, accessKeyId: entry.accessKeyId, secretAccessKey: entry.secretAccessKey }
      : null,
  );

  const next = {
    prefs: { ...defaultPrefs, ...validPrefs(data.prefs) },
    playlists: validPlaylists(data.playlists),
    playback: validPlayback(data.playback),
    history: validHistory(data.history),
    searches: Array.isArray(data.searches) ? data.searches.filter(isString) : [],
    connections,
    r2Connections,
  };

  const previous = {
    prefs: prefsStore.get(),
    playlists: playlistStore.get(),
    playback: playbackStore.get(),
    history: historyStore.get(),
    searches: searchStore.get(),
    connections: connectionStore.get(),
    r2Connections: r2Store.get(),
  };

  const newSecrets = new Map<string, string>();
  webdavSecrets.forEach((secret) => newSecrets.set(passwordKey(secret.id), secret.password));
  r2Secrets.forEach((secret) => {
    newSecrets.set(r2AccessKeyKey(secret.id), secret.accessKeyId);
    newSecrets.set(r2SecretKeyKey(secret.id), secret.secretAccessKey);
  });

  const oldSecretKeys = [
    ...previous.connections.flatMap((connection) => [passwordKey(connection.id)]),
    ...previous.r2Connections.filter((storage) => storage.id !== BUILTIN_R2_ID).flatMap((storage) => [r2AccessKeyKey(storage.id), r2SecretKeyKey(storage.id)]),
  ];
  const allSecretKeys = [...new Set([...oldSecretKeys, ...newSecrets.keys()])];
  const oldSecrets = new Map<string, string | null>();
  for (const secretKey of allSecretKeys) {
    oldSecrets.set(secretKey, await SecureStore.getItemAsync(secretKey));
  }

  const operations = [
    { apply: () => prefsStore.replace(next.prefs), rollback: () => prefsStore.replace(previous.prefs) },
    { apply: () => playlistStore.replace(next.playlists), rollback: () => playlistStore.replace(previous.playlists) },
    { apply: () => playbackStore.replace(next.playback), rollback: () => playbackStore.replace(previous.playback) },
    { apply: () => historyStore.replace(next.history), rollback: () => historyStore.replace(previous.history) },
    { apply: () => searchStore.replace(next.searches), rollback: () => searchStore.replace(previous.searches) },
    { apply: () => connectionStore.replace(next.connections), rollback: () => connectionStore.replace(previous.connections) },
    { apply: () => r2Store.replace(next.r2Connections), rollback: () => r2Store.replace(previous.r2Connections) },
  ];
  const persisted: typeof operations[number][] = [];

  try {
    for (const [secretKey, secretValue] of newSecrets) await SecureStore.setItemAsync(secretKey, secretValue);
    for (const operation of operations) {
      await operation.apply();
      persisted.push(operation);
    }
  } catch (error) {
    for (const operation of persisted.reverse()) await operation.rollback().catch(() => {});
    for (const [secretKey, previousValue] of oldSecrets) {
      if (previousValue === null) await SecureStore.deleteItemAsync(secretKey).catch(() => {});
      else await SecureStore.setItemAsync(secretKey, previousValue).catch(() => {});
    }
    throw new Error(error instanceof Error ? `Restore could not be completed: ${error.message}` : 'Restore could not be completed.');
  }

  const retained = new Set(newSecrets.keys());
  for (const oldKey of oldSecretKeys) {
    if (!retained.has(oldKey)) await SecureStore.deleteItemAsync(oldKey).catch(() => {});
  }
}

/** Restore a current backup, an older encrypted one, or a settings-and-playlists-only one. */
export async function restoreBackup(input: unknown, recoveryKey?: string): Promise<void> {
  if (isRecord(input) && input.app === 'yomi' && input.version === 3) {
    await restoreFullBackup(input);
    return;
  }

  if (isEncryptedBackup(input)) {
    const key = (recoveryKey ?? '').trim().replace(/\s+/g, '');
    if (!/^[0-9a-f]{64}$/i.test(key)) {
      throw new Error('Enter the 64-character recovery key shown when this backup was created.');
    }

    let decrypted: string;
    try {
      const encryptionKey = await AESEncryptionKey.import(key, 'hex');
      decrypted = await aesDecryptAsync(AESSealedData.fromCombined(input.payload), encryptionKey, { output: 'base64' }) as string;
    } catch {
      throw new Error('The recovery key is incorrect, or the backup file is damaged.');
    }

    let payload: unknown;
    try {
      payload = JSON.parse(fromBase64Utf8(decrypted));
    } catch {
      throw new Error('The backup contents are invalid or damaged.');
    }
    await restoreFullBackup(payload);
    return;
  }

  if (isRecord(input) && input.app === 'yomi' && input.version === undefined) {
    await restoreLegacyBackup(input);
    return;
  }
  throw new Error('This Yomi backup format is not supported.');
}
