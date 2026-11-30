/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hmacSha256Hex, sha256Hex, utf8Bytes } from '../src/lib/r2-crypto';
import { presignR2Url } from '../src/lib/r2';
import {
  canonicalQuery, encodeS3Key, encodeS3Segment, isR2Video, localFileName, parseAccountId, parseR2ListPage, parseR2Uri, r2Uri, renamedKey,
} from '../src/lib/r2-utils';

test('SHA-256 and HMAC-SHA256 match published test vectors', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(
    hmacSha256Hex(new Uint8Array(20).fill(0x0b), 'Hi There'),
    'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7',
  );
  assert.equal(sha256Hex('پاس'), '216b24eba10be18576712ea42efb9281388e141867e1451436f1a41eebd06f91');
  assert.equal(utf8Bytes('a').length, 1);
});

test('encodes S3 keys and canonical query values safely', () => {
  assert.equal(encodeS3Segment("space !'()*"), 'space%20%21%27%28%29%2A');
  assert.equal(encodeS3Key('Series A/Episode 01.mp4'), 'Series%20A/Episode%2001.mp4');
  assert.equal(
    canonicalQuery([['prefix', 'Folder A/'], ['list-type', '2'], ['continuation-token', 'a+b']]),
    'continuation-token=a%2Bb&list-type=2&prefix=Folder%20A%2F',
  );
});

test('parses a paginated ListObjectsV2 response and decodes XML object keys', () => {
  const page = parseR2ListPage(`<?xml version="1.0"?>
    <ListBucketResult>
      <IsTruncated>true</IsTruncated>
      <NextContinuationToken>next&amp;token</NextContinuationToken>
      <Contents><Key>Shows/A&amp;B/Episode 01.mp4</Key><LastModified>2026-11-26T10:00:00.000Z</LastModified><Size>2048</Size></Contents>
      <Contents><Key>Shows/Episode 02.mkv</Key><LastModified>invalid</LastModified><Size>bad</Size></Contents>
    </ListBucketResult>`);
  assert.equal(page.isTruncated, true);
  assert.equal(page.nextContinuationToken, 'next&token');
  assert.deepEqual(page.objects, [
    { key: 'Shows/A&B/Episode 01.mp4', size: 2048, lastModified: Date.parse('2026-11-26T10:00:00.000Z') },
    { key: 'Shows/Episode 02.mkv', size: 0, lastModified: 0 },
  ]);
});

test('keeps spaces at the ends of object keys', () => {
  const page = parseR2ListPage('<ListBucketResult><Contents><Key> lead.mp4 </Key><Size>1</Size></Contents></ListBucketResult>');
  assert.equal(page.objects[0].key, ' lead.mp4 ');
});

test('renaming keeps the folder and a video extension', () => {
  assert.equal(renamedKey('A/B/old.mkv', ' new '), 'A/B/new.mkv');
  assert.equal(renamedKey('old.mkv', 'Mr. Robot'), 'Mr. Robot.mkv');
  assert.equal(renamedKey('old.mkv', 'new.mp4'), 'new.mp4');
  assert.throws(() => renamedKey('old.mkv', 'a/b'));
  assert.throws(() => renamedKey('old.mkv', '  '));
  assert.throws(() => renamedKey('old.mkv', 'é'.repeat(600)));
});

test('r2:// addresses survive special characters', () => {
  const key = 'Shows #1/50% done? é.mp4';
  assert.deepEqual(parseR2Uri(r2Uri('abc', key)), { storageId: 'abc', key });
  assert.equal(parseR2Uri('https://example.com/a.mp4'), null);
});

test('accepts an Account ID or an S3 endpoint', () => {
  const id = '0123456789abcdef0123456789ABCDEF';
  assert.equal(parseAccountId(` ${id} `), id.toLowerCase());
  assert.equal(parseAccountId(`https://${id}.eu.r2.cloudflarestorage.com/bucket`), `${id.toLowerCase()}.eu`);
  assert.equal(parseAccountId(`https://${id}.example.com`), null);
  assert.equal(parseAccountId('nope'), null);
});

test('local file names are short and plain', () => {
  const name = localFileName(`dir/${'long é '.repeat(60)}.mkv`);
  assert.ok(name.length <= 125 && name.endsWith('.mkv') && /^[ -~]+$/.test(name));
  assert.equal(isR2Video('a/live.m3u8'), false);
  assert.equal(isR2Video('a/film.MKV'), true);
});

// Signature checked against botocore's S3SigV4QueryAuth.
test('presigned links match the AWS reference implementation', () => {
  const url = presignR2Url(
    { accountId: 'abc', bucket: 'my-bucket', accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY' },
    'Movies/My Film (2024) [1080p].mkv',
    3600,
    new Date('2026-11-26T10:20:30Z'),
  );
  assert.ok(url.startsWith('https://abc.r2.cloudflarestorage.com/my-bucket/Movies/My%20Film%20%282024%29%20%5B1080p%5D.mkv?'));
  assert.ok(url.endsWith('&X-Amz-Signature=74d0fd01e11d09930d7f82b45dbeb183dd77861c88425c9312ebd9484beeb778'));
});

test('temporary credentials add their token to a signed link', () => {
  const credentials = { accountId: 'a'.repeat(32), bucket: 'videos', accessKeyId: 'id', secretAccessKey: 'secret' };
  const when = new Date('2026-01-01T00:00:00Z');
  const plain = new URL(presignR2Url(credentials, "World's film.mp4", 60, when));
  const temporary = new URL(presignR2Url({ ...credentials, sessionToken: 'a+b/c=' }, "World's film.mp4", 60, when));
  assert.equal(plain.searchParams.get('X-Amz-Security-Token'), null);
  assert.equal(temporary.searchParams.get('X-Amz-Security-Token'), 'a+b/c=');
  assert.notEqual(temporary.searchParams.get('X-Amz-Signature'), plain.searchParams.get('X-Amz-Signature'));
});
