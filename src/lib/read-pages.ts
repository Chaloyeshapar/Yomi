/**
 * Reads a media library page by page. Pages are handed over as they arrive, and one row the
 * system cannot read is stepped over instead of hiding every video.
 */
export type Page<T> = { assets: T[]; hasNextPage: boolean; endCursor: string };

/** This many unreadable rows in a row means the library itself is failing. */
const MAX_BAD_ROWS = 3;

export async function readPages<T>(
  fetchPage: (first: number, after: string | undefined) => Promise<Page<T>>,
  onPage: (assets: T[]) => void,
  size = 200,
): Promise<void> {
  let offset = 0;
  let first = size;
  let bad = 0;
  let read = 0;
  for (;;) {
    let page: Page<T>;
    try {
      page = await fetchPage(first, offset ? String(offset) : undefined);
    } catch (error) {
      // Narrow down to the row that fails.
      if (first > 1) {
        first = Math.max(1, Math.floor(first / 4));
        continue;
      }
      if (++bad >= MAX_BAD_ROWS) {
        // Keep what was read; only an entirely unreadable library is an error.
        if (read) return;
        throw error;
      }
      offset++;
      continue;
    }
    bad = 0;
    read += page.assets.length;
    onPage(page.assets);
    if (!page.hasNextPage) return;
    const next = Number(page.endCursor);
    // A cursor that does not move would loop for ever.
    if (!(next > offset)) return;
    offset = next;
    first = size;
  }
}
