/**
 * A tiny picture for each R2 video, fetched once. Only a small piece of the video is
 * downloaded (see thumbnail-parts), never the link handed to the system to read freely.
 * If the bucket has a small image with the video's name, that is used instead.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import { fetch } from 'expo/fetch';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { getSharedDriveStreamSource, lockSharedDrive, sharedDriveIsUnlocked } from './shared-drive';
import { presignR2Url } from './r2';
import { sha256Hex } from './r2-crypto';
import { findDownload, r2Credentials } from './r2-library';
import { BUILTIN_R2_ID, r2Uri, type R2ListedObject } from './r2-utils';
import { getThumbnailConfig } from './thumbnail-config';
import { thumbnailParts, TooLarge, type Part } from './thumbnail-parts';

const TIMEOUT_MS = 30_000;

async function objectUrl(storageId: string, key: string): Promise<{ url: string; headers?: Record<string, string> }> {
  return storageId === BUILTIN_R2_ID
    ? getSharedDriveStreamSource(key)
    : { url: presignR2Url(await r2Credentials(storageId), key) };
}
/** Each try can use data, so a video that keeps failing is left alone until a restart. */
const MAX_TRIES = 2;

const memory = new Map<string, string>();
const waiting = new Map<string, Set<(value: string | null) => void>>();
type Job = { id: string; storageId: string; object: R2ListedObject };
const queue: Job[] = [];
const failures = new Map<string, number>();
// The job being read now, so a row that comes back does not queue it a second time.
let running = '';
let busy = false;

const folder = () => new Directory(Paths.cache, 'r2-thumbnails');
const fileName = (id: string) => sha256Hex(id).slice(0, 32);
const fileFor = (id: string) => new File(folder(), `${fileName(id)}.jpg`);
// Marks a video with no readable frame within the data limit, so it is not downloaded
// again. A different limit gives those videos another chance.
const markerFor = (id: string) => new File(folder(), `${fileName(id)}.skip`);

/** What is already known on the phone, so no data is needed. */
function saved(id: string): string | null | undefined {
  if (memory.has(id)) return memory.get(id);
  if ((failures.get(id) ?? 0) >= MAX_TRIES) return null;
  try {
    const file = fileFor(id);
    if (file.exists) {
      memory.set(id, file.uri);
      return file.uri;
    }
    if (markerFor(id).exists) return null;
  } catch {
    // Treat as not saved.
  }
  return undefined;
}

/** Bounds a native operation so a stalled server cannot hold up the queue forever. */
function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** iOS can only take a frame from a loaded item. */
function loaded(player: VideoPlayer) {
  return new Promise<void>((resolve, reject) => {
    player.addListener('sourceLoad', () => resolve());
    player.addListener('statusChange', ({ status }) => {
      if (status === 'error') reject(new Error('unplayable'));
    });
  });
}

/** Downloads exactly the range asked for, or nothing at all. */
async function readRange(url: string, offset: number, length: number, headers: Record<string, string> = {}, lockOnUnauthorized = false): Promise<Uint8Array> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: { ...headers, Range: `bytes=${offset}-${offset + length - 1}` }, signal: abort.signal });
    if (response.status === 401 && lockOnUnauthorized) lockSharedDrive();
    // Anything else would mean the whole video is on its way.
    if (response.status !== 206) {
      abort.abort();
      throw new Error('range refused');
    }
    return await response.bytes();
  } finally {
    clearTimeout(timer);
  }
}

/** Puts the pieces at their real positions; the gaps in between are never written. */
function writeParts(file: File, parts: Part[]) {
  file.create({ overwrite: true });
  const handle = file.open();
  try {
    for (const part of parts) {
      handle.offset = part.offset;
      handle.writeBytes(part.bytes);
    }
  } finally {
    handle.close();
  }
}

async function saveFrame(videoUri: string, target: File, config: ReturnType<typeof getThumbnailConfig>) {
  const player = createVideoPlayer({ uri: videoUri });
  try {
    // Android reads the frame straight from the file, without waiting for the player.
    if (Platform.OS !== 'android') await withTimeout(loaded(player));
    const [frame] = await withTimeout(player.generateThumbnailsAsync(0, { maxWidth: config.width, maxHeight: config.height }));
    if (!frame) throw new Error('no frame');
    const context = ImageManipulator.manipulate(frame);
    const image = await context.renderAsync();
    const result = await image.saveAsync({ compress: config.quality, format: SaveFormat.JPEG });
    context.release();
    image.release();
    frame.release();
    await new File(result.uri).move(target);
  } finally {
    player.release();
  }
}

async function savePoster(source: File, target: File, config: ReturnType<typeof getThumbnailConfig>) {
  const context = ImageManipulator.manipulate(source.uri, { maxWidth: config.width, maxHeight: config.height });
  try {
    const image = await context.renderAsync();
    try {
      const result = await image.saveAsync({ compress: config.quality, format: SaveFormat.JPEG });
      await new File(result.uri).move(target);
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

async function capture({ id, storageId, object }: Job): Promise<string> {
  const config = getThumbnailConfig();
  folder().create({ idempotent: true, intermediates: true });
  const target = fileFor(id);
  if (target.exists) target.delete();

  const download = findDownload(storageId, object.key, object.size);
  const poster = object.poster;
  if (!download && poster && poster.size <= config.maxKB * 1000) {
    const source = await objectUrl(storageId, poster.key);
    const posterFile = new File(folder(), fileName(id) + '-poster' + poster.key.slice(poster.key.lastIndexOf('.')));
    try {
      writeParts(posterFile, [{ offset: 0, bytes: await readRange(source.url, 0, poster.size, source.headers, storageId === BUILTIN_R2_ID) }]);
      await savePoster(posterFile, target, config);
      return target.uri;
    } finally {
      if (posterFile.exists) posterFile.delete();
    }
  }

  const sample = new File(folder(), `${fileName(id)}.${/\.([a-z0-9]{1,5})$/i.exec(object.key)?.[1] ?? 'mp4'}`);
  try {
    if (!download) {
      const source = await objectUrl(storageId, object.key);
      try {
        writeParts(sample, await thumbnailParts(object.size, (offset, length) => readRange(source.url, offset, length, source.headers, storageId === BUILTIN_R2_ID), config.maxKB * 1000));
      } catch (error) {
        // Remember videos over the data limit so even their start is not fetched again.
        if (error instanceof TooLarge) markerFor(id).create({ overwrite: true });
        throw error;
      }
    }
    try {
      await saveFrame(download?.uri ?? sample.uri, target, config);
    } catch (error) {
      // A decoder timeout can be temporary; only cache other frame/format failures permanently.
      if (!(error instanceof Error && error.message === 'timeout')) markerFor(id).create({ overwrite: true });
      throw error;
    }
    return target.uri;
  } finally {
    if (sample.exists) sample.delete();
  }
}

async function work() {
  if (busy) return;
  busy = true;
  // Newest request first: those rows are the ones on screen now.
  for (let job = queue.pop(); job; job = queue.pop()) {
    running = job.id;
    let picture: string | null = null;
    try {
      picture = await capture(job);
    } catch {
      // The film icon stays.
    }
    running = '';
    if (picture) memory.set(job.id, picture);
    // A job cut off by the shared storage locking does not count against the video.
    else if (job.storageId !== BUILTIN_R2_ID || sharedDriveIsUnlocked()) failures.set(job.id, (failures.get(job.id) ?? 0) + 1);
    waiting.get(job.id)?.forEach((notify) => notify(picture));
    waiting.delete(job.id);
  }
  busy = false;
}

export function clearR2Thumbnails() {
  memory.clear();
  failures.clear();
  if (folder().exists) folder().delete();
}

/** `load` is false while the list is hidden, so thumbnails do not compete with playback. */
export function useR2Thumbnail(storageId: string, object: R2ListedObject, enabled: boolean, load: boolean) {
  const uri = r2Uri(storageId, object.key);
  // A changed file gets a new picture.
  const config = getThumbnailConfig();
  const id = `${uri}|${object.size}|${object.lastModified}|${config.maxKB}|${config.width}|${config.quality}`;
  const [result, setResult] = useState<{ id: string; picture: string | null }>();

  useEffect(() => {
    if (!enabled || !load || saved(id) !== undefined) return;
    const notify = (picture: string | null) => setResult({ id, picture });
    let listeners = waiting.get(id);
    if (!listeners) {
      waiting.set(id, (listeners = new Set()));
      if (running !== id) queue.push({ id, storageId, object });
    }
    listeners.add(notify);
    void work();
    return () => {
      const current = waiting.get(id);
      current?.delete(notify);
      if (!current || current.size) return;
      // Nobody is looking any more: drop it before it uses any data.
      waiting.delete(id);
      const index = queue.findIndex((job) => job.id === id);
      if (index >= 0) queue.splice(index, 1);
    };
  }, [id, storageId, object, enabled, load]);

  if (!enabled) return null;
  return (result?.id === id ? result.picture : saved(id)) ?? null;
}
