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

/** Takes a frame at a random moment. */
async function capture(uri: string, size: number): Promise<VideoThumbnail | null> {
  const source = await resolveSource({ uri, title: '', size });
  const player = createVideoPlayer(source);
  try {
    // Only a frame is wanted, so do not buffer ahead.
    player.bufferOptions = { preferredForwardBufferDuration: 1, minBufferForPlayback: 0.5 };
    const duration = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 20_000);
      const done = (action: () => void) => {
        clearTimeout(timer);
        action();
      };
      player.addListener('sourceLoad', ({ duration: length }) => done(() => resolve(length)));
      player.addListener('statusChange', ({ status }) => {
        if (status === 'error') done(() => reject(new Error('unplayable')));
      });
    });
    const at = duration > 0 ? duration * (0.1 + Math.random() * 0.6) : 0;
    const [frame] = await player.generateThumbnailsAsync(at, { maxWidth: 176, maxHeight: 104 });
    return frame ?? null;
  } finally {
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
      // A hung server must not stall every later thumbnail.
      frame = await Promise.race([
        capture(job.uri, job.size),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 40_000)),
      ]);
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
