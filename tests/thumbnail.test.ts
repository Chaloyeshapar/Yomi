/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { videosWithPosters } from '../src/lib/r2-utils';
import { HEAD_BYTES, INDEX_LIMIT, thumbnailParts } from '../src/lib/thumbnail-parts';

const box = (type: string, size: number) => {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(size);
  header.write(type, 4);
  return Buffer.concat([header, Buffer.alloc(size - 8)]);
};

async function fetched(file: Buffer) {
  let total = 0;
  const parts = await thumbnailParts(file.length, async (offset, length) => {
    total += length;
    return file.subarray(offset, offset + length);
  });
  return { parts, total };
}

test('a large video costs only its start when the index is at the front', async () => {
  const { total } = await fetched(Buffer.concat([box('ftyp', 24), box('moov', 40_000), box('mdat', 20_000_000)]));
  assert.equal(total, HEAD_BYTES);
});

test('an index at the end is fetched on its own, not the video before it', async () => {
  const file = Buffer.concat([box('ftyp', 24), box('mdat', 20_000_000), box('moov', 300_000)]);
  const { parts, total } = await fetched(file);
  assert.ok(total <= HEAD_BYTES + 300_000);
  const last = parts[parts.length - 1];
  assert.equal(last.offset + last.bytes.length, file.length);
});

test('an oversized index is refused, and other formats take only the start', async () => {
  await assert.rejects(fetched(Buffer.concat([box('ftyp', 24), box('mdat', 1_000_000), box('moov', INDEX_LIMIT + 1)])));
  assert.equal((await fetched(Buffer.alloc(20_000_000))).total, HEAD_BYTES);
});

test('matches small pictures to videos of the same name', () => {
  const object = (key: string, size = 10) => ({ key, size, lastModified: 0 });
  const result = videosWithPosters([object('a/Film.mp4'), object('a/Film.jpg'), object('Big.mkv'), object('Big.png', 5_000_000)]);
  assert.deepEqual(result.map((o) => [o.key, o.poster?.key]), [['a/Film.mp4', 'a/Film.jpg'], ['Big.mkv', undefined]]);
});
