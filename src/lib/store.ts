import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type {
  Connection, ContentScale, DoubleTap, HistoryEntry, LoopMode, OrientationMode, PlaybackState,
  PlayItem, Playlist, R2Connection, R2Download, SortBy, ViewMode,
} from './types';

export const defaultPrefs = {
  // Appearance
  theme: 'system' as 'system' | 'light' | 'dark',
  amoled: false,
  liquidGlass: true,
  showPlaylists: false,
  folderColors: {} as Record<string, string>,
  // Player buttons
  controlSize: 1,
  controlOpacity: 1,
  controlBackground: 0.55,
  hiddenButtons: [] as string[],
  // Media library
  viewMode: 'folders' as ViewMode,
  grid: false,
  sortBy: 'title' as SortBy,
  ascending: true,
  showThumbnail: true,
  showDuration: true,
  showExtension: false,
  showPath: true,
  showResolution: false,
  showSize: false,
  showProgress: true,
  markLastPlayed: true,
  newDays: 7,
  excludedFolders: [] as string[],
  historyPaused: false,
  // Player
  resume: true,
  autoplay: true,
  autoPip: true,
  backgroundPlay: false,
  loop: 'off' as LoopMode,
  shuffle: false,
  speed: 1,
  orientation: 'video' as OrientationMode,
  scale: 'fit' as ContentScale,
  controlsTimeout: 4,
  showRemaining: false,
  rememberSelections: true,
  rememberBrightness: false,
  brightness: 0.5,
  // Gestures
  seekGesture: true,
  seekSensitivity: 0.5,
  volumeGesture: true,
  volumeSensitivity: 0.5,
  brightnessGesture: true,
  brightnessSensitivity: 0.5,
  zoomGesture: true,
  panGesture: false,
  doubleTap: 'both' as DoubleTap,
  seekIncrement: 10,
  holdToSpeed: true,
  longPressSpeed: 2,
  // Network downloads
  r2DownloadsToGallery: false,
  r2Thumbnails: false,
  // Distinguishes a deliberate opt-in from the old enabled-by-default setting.
  r2ThumbnailsConfigured: false,
  // Audio and subtitles
  audioLanguage: '',
  subtitleLanguage: '',
  subtitleSize: 20,
  subtitleBold: true,
  subtitleBackground: false,
  subtitleOffset: 0,
};
export type Prefs = typeof defaultPrefs;

const stores: { hydrate: () => Promise<void> }[] = [];

function createStore<T>(key: string, initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const get = () => value;
  const set = (next: T | ((current: T) => T)) => {
    value = typeof next === 'function' ? (next as (current: T) => T)(value) : next;
    emit();
    AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
  };
  const store = {
    get,
    set,
    /** Persist a complete replacement before publishing it to subscribers. */
    async replace(next: T) {
      await AsyncStorage.setItem(key, JSON.stringify(next));
      value = next;
      emit();
    },
    use: () => useSyncExternalStore(subscribe, get),
    async hydrate() {
      try {
        const saved = await AsyncStorage.getItem(key);
        if (!saved) return;
        const parsed = JSON.parse(saved);
        // Existing installs used to have R2 thumbnails enabled by default. Migrate those users
        // to the new opt-in default once, while preserving a preference they explicitly choose.
        const migrateR2Thumbnails =
          key === 'yomi.prefs' &&
          parsed && typeof parsed === 'object' &&
          !Object.prototype.hasOwnProperty.call(parsed, 'r2ThumbnailsConfigured');
        // Merge objects so settings added in later versions keep their defaults.
        value = Array.isArray(initial)
          ? parsed
          : ({
              ...initial,
              ...parsed,
              ...(migrateR2Thumbnails ? { r2Thumbnails: false, r2ThumbnailsConfigured: false } : {}),
            } as T);
        if (migrateR2Thumbnails) AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
        emit();
      } catch {
        // A corrupt entry falls back to the default.
      }
    },
  };
  stores.push(store);
  return store;
}

export const prefsStore = createStore<Prefs>('yomi.prefs', defaultPrefs);
export const playbackStore = createStore<Record<string, PlaybackState>>('yomi.playback', {});
export const historyStore = createStore<HistoryEntry[]>('yomi.history', []);
export const playlistStore = createStore<Playlist[]>('yomi.playlists', []);
export const searchStore = createStore<string[]>('yomi.searches', []);
export const connectionStore = createStore<Connection[]>('yomi.connections', []);
export const r2Store = createStore<R2Connection[]>('yomi.r2.connections', []);
export const r2DownloadsStore = createStore<R2Download[]>('yomi.r2.downloads', []);

export const hydrateStores = () => Promise.all(stores.map((s) => s.hydrate()));

export const setPrefs = (patch: Partial<Prefs>) =>
  prefsStore.set((p) => ({
    ...p,
    ...patch,
    ...(Object.prototype.hasOwnProperty.call(patch, 'r2Thumbnails') ? { r2ThumbnailsConfigured: true } : {}),
  }));

export function savePlayback(uri: string, patch: Partial<PlaybackState>) {
  playbackStore.set((all) => ({
    ...all,
    [uri]: { ...(all[uri] ?? { position: 0, duration: 0, lastPlayed: 0 }), ...patch },
  }));
}

export function addToHistory(item: PlayItem) {
  if (prefsStore.get().historyPaused) return;
  // Headers hold credentials, so they never go into plain storage.
  const { uri, title, duration, size } = item;
  historyStore.set((list) =>
    [{ uri, title, duration, size, playedAt: Date.now() }, ...list.filter((e) => e.uri !== uri)].slice(0, 200),
  );
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const stored = ({ uri, title, duration }: PlayItem): PlayItem => ({ uri, title, duration });

export function createPlaylist(name: string, items: PlayItem[] = []) {
  playlistStore.set((list) => [...list, { id: newId(), name, items: items.map(stored) }]);
}

export function addToPlaylist(id: string, items: PlayItem[]) {
  playlistStore.set((list) =>
    list.map((p) =>
      p.id === id
        ? { ...p, items: [...p.items, ...items.filter((i) => !p.items.some((x) => x.uri === i.uri)).map(stored)] }
        : p,
    ),
  );
}

/** Moves saved progress, history and playlist entries when a network file is renamed. */
export function renameItem(from: string, to: string, title: string) {
  playbackStore.set((all) => {
    if (!all[from]) return all;
    const { [from]: state, ...rest } = all;
    return { ...rest, [to]: state };
  });
  const move = <T extends PlayItem>(item: T): T => (item.uri === from ? { ...item, uri: to, title } : item);
  historyStore.set((list) => list.map(move));
  playlistStore.set((list) => list.map((p) => ({ ...p, items: p.items.map(move) })));
}

export const forgetHistory = (matches: (uri: string) => boolean) =>
  historyStore.set((list) => list.filter((entry) => !matches(entry.uri)));
