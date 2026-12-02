import { File } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { naturalCompare, safeDecode } from './format';
import { readPages } from './read-pages';
import { prefsStore, type Prefs } from './store';
import type { Folder, Video } from './types';

type State = {
  status: 'loading' | 'denied' | 'ready' | 'error';
  canAskAgain: boolean;
  /** Android 14+: the user shared only some videos with Yomi. */
  limited: boolean;
  /** Why the last scan failed, to show on screen. */
  error: string;
  videos: Video[];
};

let state: State = { status: 'loading', canAskAgain: true, limited: false, error: '', videos: [] };
const listeners = new Set<() => void>();
const update = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

const sizes = new Map<string, number>();
export function fileSize(uri: string): number {
  let size = sizes.get(uri);
  if (size === undefined) {
    try {
      size = new File(uri).size ?? 0;
    } catch {
      size = 0;
    }
    sizes.set(uri, size);
  }
  return size;
}

function toVideo(a: MediaLibrary.Asset, albums: Map<string, string>): Video {
  const path = safeDecode(a.uri.replace(/^file:\/\//, ''));
  return {
    id: a.id,
    uri: a.uri,
    title: a.filename,
    folder: Platform.OS === 'ios' ? `/${albums.get(a.id) ?? 'All videos'}` : path.slice(0, path.lastIndexOf('/')),
    duration: a.duration,
    width: a.width,
    height: a.height,
    modified: a.modificationTime,
  };
}

async function scan(onProgress: (videos: Video[]) => void): Promise<Video[]> {
  const albums = new Map<string, string>();
  if (Platform.OS === 'ios') {
    // iOS has no folders; albums stand in for them.
    for (const album of await MediaLibrary.getAlbumsAsync()) {
      const page = await MediaLibrary.getAssetsAsync({ album, mediaType: 'video', first: 1000 });
      page.assets.forEach((a) => albums.set(a.id, album.title));
    }
  }
  let videos: Video[] = [];
  await readPages(
    (first, after) => MediaLibrary.getAssetsAsync({ mediaType: 'video', first, after }),
    (assets) => {
      videos = videos.concat(assets.map((a) => toVideo(a, albums)));
      onProgress(videos);
    },
  );
  return videos;
}

let loading: Promise<void> | null = null;

export function refreshLibrary(ask = false): Promise<void> {
  loading ??= (async () => {
    try {
      const permission = ask
        ? await MediaLibrary.requestPermissionsAsync(false, ['video'])
        : await MediaLibrary.getPermissionsAsync(false, ['video']);
      if (!permission.granted) {
        update({ status: 'denied', canAskAgain: permission.canAskAgain, videos: [] });
        return;
      }
      update({ limited: permission.accessPrivileges === 'limited' });
      sizes.clear();
      // The first scan shows videos as they are found; later ones swap the list once done.
      const first = !state.videos.length;
      const videos = await scan((found) => {
        if (first && found.length) update({ status: 'ready', videos: found });
      });
      update({ status: 'ready', error: '', videos });
    } catch (error) {
      console.warn('Could not scan videos', error);
      const message = error instanceof Error ? error.message : String(error);
      // A failed refresh keeps the videos already listed.
      update(state.videos.length ? { error: message } : { status: 'error', error: message });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Android 14+: lets the user share more videos with Yomi. */
export async function chooseMoreVideos() {
  try {
    await MediaLibrary.presentPermissionsPickerAsync(['video']);
  } catch (error) {
    console.warn('Could not open the video picker', error);
  }
  await refreshLibrary();
}

export const deleteVideos = async (videos: Video[]) => {
  const done = await MediaLibrary.deleteAssetsAsync(videos.map((v) => v.id));
  if (done) await refreshLibrary();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useLibrary() {
  const current = useSyncExternalStore(subscribe, () => state);
  const excluded = prefsStore.useSelector((p) => p.excludedFolders);
  const videos = useMemo(
    () => current.videos.filter((v) => !excluded.includes(v.folder)),
    [current.videos, excluded],
  );
  return { ...current, videos, allVideos: current.videos };
}

/** Mount once: loads the library and keeps it fresh. */
export function useLibrarySync() {
  useEffect(() => {
    refreshLibrary(true);
    const app = AppState.addEventListener('change', (s) => s === 'active' && refreshLibrary());
    return () => app.remove();
  }, []);
}

export function groupFolders(videos: Video[]): Folder[] {
  const map = new Map<string, Folder>();
  for (const video of videos) {
    let folder = map.get(video.folder);
    if (!folder) {
      folder = { path: video.folder, name: video.folder.split('/').pop() || 'Storage', videos: [], duration: 0, modified: 0 };
      map.set(video.folder, folder);
    }
    folder.videos.push(video);
    folder.duration += video.duration;
    folder.modified = Math.max(folder.modified, video.modified);
  }
  return [...map.values()];
}

type SortPrefs = Pick<Prefs, 'sortBy' | 'ascending'>;

export function sortVideos(videos: Video[], { sortBy, ascending }: SortPrefs): Video[] {
  const byTitle = (a: Video, b: Video) => naturalCompare(a.title, b.title);
  const compare: Record<SortPrefs['sortBy'], (a: Video, b: Video) => number> = {
    title: byTitle,
    duration: (a, b) => a.duration - b.duration || byTitle(a, b),
    path: (a, b) => naturalCompare(a.uri, b.uri),
    size: (a, b) => fileSize(a.uri) - fileSize(b.uri) || byTitle(a, b),
    date: (a, b) => a.modified - b.modified || byTitle(a, b),
  };
  return [...videos].sort((a, b) => (ascending ? 1 : -1) * compare[sortBy](a, b));
}

export function sortFolders(folders: Folder[], { sortBy, ascending }: SortPrefs): Folder[] {
  const byName = (a: Folder, b: Folder) => naturalCompare(a.name, b.name);
  const total = (f: Folder) => f.videos.reduce((sum, v) => sum + fileSize(v.uri), 0);
  const compare: Record<SortPrefs['sortBy'], (a: Folder, b: Folder) => number> = {
    title: byName,
    duration: (a, b) => a.duration - b.duration || byName(a, b),
    path: (a, b) => naturalCompare(a.path, b.path),
    size: (a, b) => total(a) - total(b) || byName(a, b),
    date: (a, b) => a.modified - b.modified || byName(a, b),
  };
  return [...folders].sort((a, b) => (ascending ? 1 : -1) * compare[sortBy](a, b));
}

/**
 * One level of the folder tree: the child directories of `path` that contain videos, and
 * the videos directly inside it. Chains with a single child are collapsed.
 */
export function treeLevel(videos: Video[], path: string) {
  const inside = videos.filter((v) => v.folder === path || v.folder.startsWith(`${path}/`));
  const direct = inside.filter((v) => v.folder === path);
  const children = new Map<string, Video[]>();
  for (const v of inside) {
    if (v.folder === path) continue;
    const child = `${path}/${v.folder.slice(path.length + 1).split('/')[0]}`;
    children.set(child, [...(children.get(child) ?? []), v]);
  }
  const folders: Folder[] = [...children].map(([childPath, list]) => {
    let deepest = childPath;
    while (!list.some((v) => v.folder === deepest)) {
      const next = new Set(list.map((v) => v.folder.slice(deepest.length + 1).split('/')[0]));
      if (next.size !== 1) break;
      deepest = `${deepest}/${[...next][0]}`;
    }
    return {
      path: deepest,
      name: deepest.split('/').pop() || deepest,
      videos: list,
      duration: list.reduce((s, v) => s + v.duration, 0),
      modified: list.reduce((m, v) => Math.max(m, v.modified), 0),
    };
  });
  return { folders, videos: direct };
}

export function treeRoot(videos: Video[]): string {
  if (!videos.length) return '';
  let common = videos[0].folder.split('/');
  for (const v of videos) {
    const parts = v.folder.split('/');
    let i = 0;
    while (i < common.length && common[i] === parts[i]) i++;
    common = common.slice(0, i);
  }
  return common.join('/');
}
