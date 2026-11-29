/**
 * The first frame of each R2 video, saved as a tiny JPEG so it is only ever fetched once.
 * Videos are read one at a time, which keeps slow connections and low-end phones usable.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { sha256Hex } from './r2-crypto';
import { r2Uri, type R2ListedObject } from './r2-utils';
import { resolveSource } from './sources';

const MAX_WIDTH = 256;
const MAX_HEIGHT = 160;
const QUALITY = 0.4;
const TIMEOUT_MS = 20_000;

const RETRY_MS = 60_000;

const memory = new Map<string, string>();
// When a frame last failed, so a weak connection is not hit again straight away.
const failed = new Map<string, number>();
const waiting = new Map<string, Set<(value: string | null) => void>>();
const queue: { id: string; uri: string; size: number }[] = [];
let busy = false;

const folder = () => new Directory(Paths.cache, 'r2-thumbnails');
const fileFor = (id: string) => new File(folder(), `${sha256Hex(id).slice(0, 32)}.jpg`);

/** A picture already on the phone, so no data is needed. */
function saved(id: string): string | null | undefined {
  if (memory.has(id)) return memory.get(id);
  if (Date.now() - (failed.get(id) ?? 0) < RETRY_MS) return null;
  try {
    const file = fileFor(id);
    if (!file.exists) return undefined;
    memory.set(id, file.uri);
    return file.uri;
  } catch {
    return undefined;
  }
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

async function capture(id: string, uri: string, size: number): Promise<string> {
  const player = createVideoPlayer(await resolveSource({ uri, title: '', size }));
  try {
    // The player is only a handle for the frame, so let it download as little as possible.
    player.bufferOptions = { preferredForwardBufferDuration: 1, minBufferForPlayback: 1, maxBufferBytes: 128 * 1024 };
    // Android reads the frame straight from the source, without waiting for the player.
    if (Platform.OS !== 'android') await withTimeout(loaded(player));
    // The first frame needs the least data and decoding.
    const [frame] = await withTimeout(player.generateThumbnailsAsync(0, { maxWidth: MAX_WIDTH, maxHeight: MAX_HEIGHT }));
    if (!frame) throw new Error('no frame');
    const context = ImageManipulator.manipulate(frame);
    const image = await context.renderAsync();
    const result = await image.saveAsync({ compress: QUALITY, format: SaveFormat.JPEG });
    context.release();
    image.release();
    frame.release();
    folder().create({ idempotent: true, intermediates: true });
    const target = fileFor(id);
    if (target.exists) target.delete();
    const temporary = new File(result.uri);
    await temporary.move(target);
    return fileFor(id).uri;
  } finally {
    player.release();
  }
}

async function work() {
  if (busy) return;
  busy = true;
  // Newest request first: those rows are the ones on screen now.
  for (let job = queue.pop(); job; job = queue.pop()) {
    let picture: string | null = null;
    try {
      picture = await capture(job.id, job.uri, job.size);
    } catch {
      // The film icon stays; scrolling back later tries again.
    }
    if (picture) memory.set(job.id, picture);
    else failed.set(job.id, Date.now());
    waiting.get(job.id)?.forEach((notify) => notify(picture));
    waiting.delete(job.id);
  }
  busy = false;
}

export function clearR2Thumbnails() {
  memory.clear();
  failed.clear();
  if (folder().exists) folder().delete();
}

/** `load` is false while the list is hidden, so thumbnails do not compete with playback. */
export function useR2Thumbnail(storageId: string, object: R2ListedObject, enabled: boolean, load: boolean) {
  const uri = r2Uri(storageId, object.key);
  // A changed file gets a new picture.
  const id = `${uri}|${object.size}|${object.lastModified}`;
  const [result, setResult] = useState<{ id: string; picture: string | null }>();

  useEffect(() => {
    if (!enabled || !load || saved(id) !== undefined) return;
    const notify = (picture: string | null) => setResult({ id, picture });
    let listeners = waiting.get(id);
    if (!listeners) {
      waiting.set(id, (listeners = new Set()));
      queue.push({ id, uri, size: object.size });
    }
    listeners.add(notify);
    void work();
    return () => {
      const current = waiting.get(id);
      current?.delete(notify);
      // Nobody is looking any more: drop it if it has not started.
      const index = queue.findIndex((job) => job.id === id);
      if (current && !current.size && index >= 0) {
        queue.splice(index, 1);
        waiting.delete(id);
      }
    };
  }, [id, uri, object.size, enabled, load]);

  if (!enabled) return null;
  return (result?.id === id ? result.picture : saved(id)) ?? null;
}
