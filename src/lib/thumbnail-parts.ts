/**
 * Works out the few pieces of a remote video needed to show its first frame, so a
 * thumbnail can never use more than a small, fixed amount of data.
 */

/** The start of the file, where the first frame is. */
export const HEAD_BYTES = 512 * 1024;
/** Some MP4 files keep their index at the end. A bigger index than this is not fetched. */
export const INDEX_LIMIT = 2 * 1024 * 1024;
const PEEK_BYTES = 32 * 1024;

export type Part = { offset: number; bytes: Uint8Array };
/** Reads `length` bytes starting at `offset`. */
export type ReadRange = (offset: number, length: number) => Promise<Uint8Array>;

const typeAt = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
const uint32At = (bytes: Uint8Array, at: number) =>
  bytes[at] * 0x1000000 + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3];

/** The size and name of the MP4 box starting at `at`, if its header is all there. */
function boxAt(bytes: Uint8Array, at: number) {
  if (at + 8 > bytes.length) return null;
  let size = uint32At(bytes, at);
  if (size === 1) {
    if (at + 16 > bytes.length) return null;
    size = uint32At(bytes, at + 8) * 0x100000000 + uint32At(bytes, at + 12);
  }
  return size >= 8 ? { size, type: typeAt(bytes, at + 4) } : null;
}

export async function thumbnailParts(fileSize: number, read: ReadRange): Promise<Part[]> {
  const head = await read(0, Math.min(HEAD_BYTES, fileSize));
  const parts: Part[] = [{ offset: 0, bytes: head }];
  // MKV, WebM and the rest keep what is needed at the start.
  if (head.length >= fileSize || typeAt(head, 4) !== 'ftyp') return parts;

  let chunk = head;
  let chunkStart = 0;
  let offset = 0;
  for (let boxes = 0; boxes < 32 && offset + 8 <= fileSize; boxes++) {
    if (offset + 16 > chunkStart + chunk.length && chunkStart + chunk.length < fileSize) {
      chunkStart = offset;
      chunk = await read(offset, Math.min(PEEK_BYTES, fileSize - offset));
      parts.push({ offset, bytes: chunk });
    }
    const box = boxAt(chunk, offset - chunkStart);
    if (!box) break;
    if (box.type === 'moov') {
      const end = Math.min(offset + box.size, fileSize);
      const have = chunkStart + chunk.length;
      if (end > have) {
        if (box.size > INDEX_LIMIT) throw new Error('index too large');
        parts.push({ offset: have, bytes: await read(have, end - have) });
      }
      break;
    }
    offset += box.size;
  }
  return parts;
}
