import { router } from 'expo-router';

import type { PlayItem } from './types';

type Queue = { items: PlayItem[]; index: number; session: number };

let queue: Queue = { items: [], index: 0, session: 0 };
const listeners = new Set<() => void>();

export const getQueue = () => queue;
export const subscribeQueue = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Replaces the queue without navigating. */
export function setQueue(items: PlayItem[], index = 0) {
  queue = { items, index, session: queue.session + 1 };
  listeners.forEach((l) => l());
}

export function setQueueIndex(index: number) {
  queue = { ...queue, index };
  listeners.forEach((l) => l());
}

export function play(items: PlayItem[], index = 0) {
  if (!items.length) return;
  setQueue(items, index);
  router.navigate('/player');
}
