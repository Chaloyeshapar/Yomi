import { titleFromUri } from '../lib/format';
import { setQueue } from '../lib/play';

/** Sends videos opened from other apps ("Open with") straight to the player. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (/^(content|file|https?):\/\//i.test(path)) {
    setQueue([{ uri: path, title: titleFromUri(path) }]);
    return '/player';
  }
  return path;
}
