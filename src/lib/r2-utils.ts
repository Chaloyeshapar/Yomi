import { naturalCompare, safeDecode } from './format';
import { VIDEO_EXTENSIONS } from './webdav';

export type R2ListedObject = {
  key: string;
  size: number;
  lastModified: number;
  /** A small ready-made picture stored next to the video. */
  poster?: { key: string; size: number };
};

/** Stable ID for the server-authenticated shared drive; preserve it for saved history and downloads. */
export const BUILTIN_R2_ID = 'builtin-r2';

export const baseName = (key: string) => key.slice(key.lastIndexOf('/') + 1);

/** HLS and DASH playlists are left out: each of their segments would need its own signature. */
export const isR2Video = (key: string) => VIDEO_EXTENSIONS.test(key) && !/\.(m3u8|mpd)$/i.test(key);

const POSTER_LIMIT = 100 * 1024;
const stem = (key: string) => key.replace(/\.[^./]+$/, '');

/** The videos of a listing, each with `name.jpg`, `.jpeg`, `.png` or `.webp` beside it if small. */
export function videosWithPosters(objects: R2ListedObject[]): R2ListedObject[] {
  const posters = new Map(
    objects
      .filter((o) => /\.(jpe?g|png|webp)$/i.test(o.key) && o.size > 0 && o.size <= POSTER_LIMIT)
      .map((o) => [stem(o.key), { key: o.key, size: o.size }]),
  );
  return objects.filter((o) => isR2Video(o.key)).map((o) => {
    const poster = posters.get(stem(o.key));
    return poster ? { ...o, poster } : o;
  });
}

/** Saved videos use r2://<storage>/<key>, so history survives the expiry of signed links. */
export const r2Uri = (storageId: string, key: string) => `r2://${storageId}/${key.split('/').map(encodeURIComponent).join('/')}`;

export function parseR2Uri(uri: string): { storageId: string; key: string } | null {
  const match = /^r2:\/\/([^/]+)\/(.+)$/.exec(uri);
  return match ? { storageId: match[1], key: match[2].split('/').map(safeDecode).join('/') } : null;
}

/** The new key for a rename: same folder, and the old extension unless a video one is typed. */
export function renamedKey(key: string, input: string): string {
  let name = input.trim();
  if (!name || name === '.' || name === '..' || /[/\\\u0000-\u001f\u007f]/.test(name)) {
    throw new Error('Enter a name without slashes or control characters.');
  }
  // Without a video extension the file would vanish from the list.
  if (!isR2Video(name)) name += /\.[^.]+$/.exec(baseName(key))?.[0] ?? '';
  const next = key.slice(0, key.length - baseName(key).length) + name;
  if (utf8Length(next) > 1024) throw new Error('That name is too long.');
  return next;
}

const utf8Length = (text: string) => encodeURIComponent(text).replace(/%[0-9A-F]{2}/g, 'x').length;

/** A short name made only of characters that Android's gallery accepts. */
export function localFileName(key: string): string {
  const clean = baseName(key).replace(/[^a-zA-Z0-9._() -]/g, '_').trim() || 'video';
  const extension = /\.[a-zA-Z0-9]{1,8}$/.exec(clean)?.[0] ?? '';
  return clean.slice(0, clean.length - extension.length).slice(0, 120) + extension;
}

/** Accepts a 32-character Account ID, or an S3 endpoint as shown in the Cloudflare dashboard. */
export function parseAccountId(input: string): string | null {
  const match = /^(?:https:\/\/)?([a-f0-9]{32}(?:\.(?:eu|fedramp))?)(?:\.r2\.cloudflarestorage\.com(?:\/[^?#]*)?)?$/i.exec(input.trim());
  return match ? match[1].toLowerCase() : null;
}

export type R2ListPage = {
  objects: R2ListedObject[];
  isTruncated: boolean;
  nextContinuationToken?: string;
};

/** RFC 3986 encoding required by AWS Signature V4 (encodeURIComponent leaves these characters unescaped). */
export function encodeS3Segment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** Encode each path segment independently so key separators remain separators. */
export function encodeS3Key(key: string): string {
  return key.split('/').map(encodeS3Segment).join('/');
}

export function canonicalQuery(params: readonly [string, string][]): string {
  return params
    .map(([key, value]) => [encodeS3Segment(key), encodeS3Segment(value)] as const)
    .sort(([keyA, valueA], [keyB, valueB]) => keyA < keyB ? -1 : keyA > keyB ? 1 : valueA < valueB ? -1 : valueA > valueB ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}

export function decodeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code: string) => {
    const lower = code.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return entity;
  });
}

function tagValue(xml: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`<(?:[\\w.-]+:)?${escaped}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${escaped}\\s*>`, 'i').exec(xml);
  // Not trimmed: spaces at either end are part of an object's name.
  return match ? decodeXml(match[1]) : '';
}

/** Parse the ListObjectsV2 XML payload without pulling an XML parser into the mobile bundle. */
export function parseR2ListPage(xml: string): R2ListPage {
  const objects: R2ListedObject[] = [];
  const blocks = xml.match(/<(?:[\w.-]+:)?Contents\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?Contents\s*>/gi) ?? [];

  for (const block of blocks) {
    const key = tagValue(block, 'Key');
    if (!key) continue;
    const rawSize = Number(tagValue(block, 'Size'));
    const parsedDate = Date.parse(tagValue(block, 'LastModified'));
    objects.push({
      key,
      size: Number.isFinite(rawSize) && rawSize >= 0 ? rawSize : 0,
      lastModified: Number.isFinite(parsedDate) ? parsedDate : 0,
    });
  }

  const isTruncated = tagValue(xml, 'IsTruncated').toLowerCase() === 'true';
  const nextContinuationToken = tagValue(xml, 'NextContinuationToken') || undefined;
  return {
    objects: objects.sort((a, b) => naturalCompare(a.key, b.key)),
    isTruncated,
    nextContinuationToken,
  };
}
