export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`;
}

export function formatSize(bytes: number): string {
  if (!bytes) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i < 2 ? 0 : 1)} ${units[i]}`;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** "Episode 2" sorts before "Episode 10". */
export const naturalCompare = (a: string, b: string) => collator.compare(a, b);

export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export const stripExtension = (name: string) => name.replace(/\.[^./]+$/, '');

export function titleFromUri(uri: string): string {
  const last = uri.split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop() || uri;
  return safeDecode(last).split('/').pop() || uri;
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
