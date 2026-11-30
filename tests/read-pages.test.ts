import assert from 'node:assert/strict';
import test from 'node:test';

import { readPages, type Page } from '../src/lib/read-pages';

/** A library of `count` rows in which reading any of `bad` fails the whole page. */
const library = (count: number, bad: number[] = []) => async (first: number, after?: string): Promise<Page<number>> => {
  const start = Number(after ?? 0);
  const end = Math.min(count, start + first);
  if (bad.some((row) => row >= start && row < end)) throw new Error('unreadable');
  return { assets: Array.from({ length: end - start }, (_, i) => start + i), hasNextPage: end < count, endCursor: String(end) };
};

async function readAll(count: number, bad: number[] = [], size = 8) {
  const got: number[] = [];
  await readPages(library(count, bad), (rows) => got.push(...rows), size);
  return got;
}

const rows = (count: number) => Array.from({ length: count }, (_, i) => i);

test('reads every page in order', async () => {
  assert.deepEqual(await readAll(30), rows(30));
  assert.deepEqual(await readAll(0), []);
});

test('one unreadable row does not hide the others', async () => {
  assert.deepEqual(await readAll(30, [0]), rows(30).slice(1));
  assert.deepEqual(await readAll(30, [13]), rows(30).filter((row) => row !== 13));
});

test('an unreadable library reports its error', async () => {
  await assert.rejects(readAll(30, rows(30)), /unreadable/);
});

test('failing rows at the end keep what was read', async () => {
  assert.deepEqual(await readAll(10, [8, 9]), rows(8));
});
