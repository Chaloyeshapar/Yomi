/** Turns a saved video address into something the player can open. */
import { presignR2Url } from './r2';
import { getSharedDriveStreamSource } from './shared-drive';
import { findDownload, r2Credentials } from './r2-library';
import { BUILTIN_R2_ID, parseR2Uri } from './r2-utils';
import { headersFor } from './secrets';
import type { PlayItem } from './types';

/**
 * The media library gives file paths as they are, so a "#" or "?" in a name would cut the
 * address short. Properly encoded addresses never hold either.
 */
const playable = (uri: string) => (uri.startsWith('file://') ? uri.replace(/#/g, '%23').replace(/\?/g, '%3F') : uri);

export async function resolveSource(item: PlayItem): Promise<{ uri: string; headers?: Record<string, string> }> {
  const r2 = parseR2Uri(item.uri);
  // History and playlists don't store passwords, so look them up again.
  if (!r2) return { uri: playable(item.uri), headers: item.headers ?? (await headersFor(item.uri)) };
  const download = findDownload(r2.storageId, r2.key, item.size);
  if (download) return { uri: download.uri };
  if (r2.storageId === BUILTIN_R2_ID) {
    const source = getSharedDriveStreamSource(r2.key);
    return { uri: source.url, headers: source.headers };
  }
  return { uri: presignR2Url(await r2Credentials(r2.storageId), r2.key) };
}
