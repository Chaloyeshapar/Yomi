/** A frame from each R2 video, taken one at a time and kept until the app closes. */
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { useEffect, useState } from 'react';

import { r2Uri, type R2ListedObject } from './r2-utils';
import { resolveSource } from './sources';

const LIMIT = 150;
// null marks a video whose frame could not be read, so it is not tried again.
const cache = new Map<string, VideoThumbnail | null>();
const waiting = new Map<string, Set<(value: VideoThumbnail | null) => void>>();
const queue: { id: string; uri: string; size: number }[] = [];
let busy = false;

const THUMBNAIL_TIMEOUT_MS = 15_000;

/** Bounds a native operation so a stalled server cannot keep a player alive indefinitely. */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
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

/** Takes one small frame at a random moment, then always releases native resources. */
async function capture(uri: string, size: number): Promise<VideoThumbnail | null> {
  const source = await resolveSource({ uri, title: '', size });
  const player = createVideoPlayer(source);
  const listeners: { remove: () => void }[] = [];

  try {
    const duration = await withTimeout(
      new Promise<number>((resolve, reject) => {
        listeners.push(player.addListener('sourceLoad', ({ duration: length }) => resolve(length)));
        listeners.push(player.addListener('statusChange', ({ status }) => {
          if (status === 'error') reject(new Error('unplayable'));
        }));
      }),
      THUMBNAIL_TIMEOUT_MS,
    );
    const at = duration > 0 ? duration * (0.1 + Math.random() * 0.6) : 0;
    const [frame] = await withTimeout(
      player.generateThumbnailsAsync(at, { maxWidth: 176, maxHeight: 104 }),
      THUMBNAIL_TIMEOUT_MS,
    );
    return frame ?? null;
  } finally {
    listeners.forEach((listener) => listener.remove());
    player.release();
  }
}

async function work() {
  if (busy) return;
  busy = true;
  // Newest request first: those rows are the ones on screen now.
  for (let job = queue.pop(); job; job = queue.pop()) {
    let frame: VideoThumbnail | null = null;
    try {
      // capture has bounded load and extraction waits and releases its player on timeout.
      frame = await capture(job.uri, job.size);
    } catch {
      // The film icon stays.
    }
    cache.set(job.id, frame);
    if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
    waiting.get(job.id)?.forEach((notify) => notify(frame));
    waiting.delete(job.id);
  }
  busy = false;
}

/** `load` is false while the list is hidden, so thumbnails do not compete with playback. */
export function useR2Thumbnail(storageId: string, object: R2ListedObject, enabled: boolean, load: boolean) {
  const uri = r2Uri(storageId, object.key);
  // A changed file gets a new picture.
  const id = `${uri}|${object.size}|${object.lastModified}`;
  const [loaded, setLoaded] = useState<{ id: string; frame: VideoThumbnail | null }>();

  useEffect(() => {
    if (!enabled || !load || cache.has(id)) return;
    const notify = (frame: VideoThumbnail | null) => setLoaded({ id, frame });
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
  return (loaded?.id === id ? loaded.frame : cache.get(id)) ?? null;
}
