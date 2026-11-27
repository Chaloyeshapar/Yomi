import { naturalCompare, safeDecode } from './format';

export type DavEntry = { name: string; url: string; isDirectory: boolean; size: number };

export const VIDEO_EXTENSIONS = /\.(mp4|mkv|webm|mov|m4v|avi|ts|m2ts|3gp|flv|mpg|mpeg|m3u8|mpd)$/i;
export const SUBTITLE_EXTENSIONS = /\.(srt|vtt|ass|ssa)$/i;

export function authHeaders(username: string, password: string): Record<string, string> {
  if (!username) return {};
  // btoa only takes Latin-1, so encode the UTF-8 bytes first.
  const bytes = encodeURIComponent(`${username}:${password}`).replace(/%([0-9A-F]{2})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
  return { Authorization: `Basic ${btoa(bytes)}` };
}

function originOf(url: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\/[^/]+/i.exec(url)?.[0] ?? '';
}

export function parsePropfind(xml: string, requestUrl: string): DavEntry[] {
  const origin = originOf(requestUrl);
  const self = safeDecode(requestUrl.slice(origin.length)).replace(/\/+$/, '');
  const entries: DavEntry[] = [];
  const responses = xml.match(/<(?:[\w-]+:)?response[\s>][\s\S]*?<\/(?:[\w-]+:)?response>/gi) ?? [];
  for (const response of responses) {
    const href = /<(?:[\w-]+:)?href[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?href>/i.exec(response)?.[1];
    if (!href) continue;
    const raw = href.trim().replace(/&amp;/g, '&');
    // Never follow an href to another host: requests carry the password.
    const path = raw.startsWith('http') ? raw.slice(originOf(raw).length) : raw;
    const decoded = safeDecode(path).replace(/\/+$/, '');
    if (decoded === self) continue;
    entries.push({
      name: decoded.split('/').pop() || decoded,
      url: origin + (path.startsWith('/') ? path : `/${path}`),
      isDirectory: /<(?:[\w-]+:)?collection[\s/>]/i.test(response),
      size: Number(/<(?:[\w-]+:)?getcontentlength[^>]*>(\d+)</i.exec(response)?.[1] ?? 0),
    });
  }
  return entries.sort(
    (a, b) => Number(b.isDirectory) - Number(a.isDirectory) || naturalCompare(a.name, b.name),
  );
}

export async function listDirectory(url: string, headers: Record<string, string>): Promise<DavEntry[]> {
  const response = await fetch(url, { method: 'PROPFIND', headers: { ...headers, Depth: '1' } });
  if (response.status === 401) throw new Error('Wrong username or password.');
  if (response.status !== 207) throw new Error(`The server answered ${response.status}. Is this a WebDAV address?`);
  return parsePropfind(await response.text(), url);
}
