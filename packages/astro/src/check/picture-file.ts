import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

/** What the check knows of a picture file without decoding it: its size on disk, and what its first bytes say. */
export interface PictureFile {
  format: 'jpg' | 'png' | 'gif' | 'webp';
  width: number;
  height: number;
  /** The file's size, in bytes. */
  bytes: number;
  /** True for a PNG with no see-through part: every pixel is a colour and nothing else. */
  opaque: boolean;
}

/**
 * A picture's format, width and height, from the start of the file. Undefined
 * for a file that isn't a JPEG, PNG, GIF or WebP, or whose start can't be read:
 * the check then says nothing about it.
 */
export function pictureFile(file: string): PictureFile | undefined {
  let bytes = 0;
  let head: Buffer;
  try {
    const opened = openSync(file, 'r');
    try {
      bytes = fstatSync(opened).size;
      // A JPEG's size sits after its metadata, which a camera can make long.
      head = Buffer.alloc(Math.min(bytes, 256 * 1024));
      readSync(opened, head, 0, head.length, 0);
    } finally {
      closeSync(opened);
    }
  } catch {
    return undefined;
  }
  const facts = (format: PictureFile['format'], width: number, height: number, opaque = false): PictureFile | undefined =>
    width > 0 && height > 0 ? { format, width, height, bytes, opaque } : undefined;

  if (head.length >= 26 && head.readUInt32BE(0) === 0x89504e47 && head.toString('latin1', 12, 16) === 'IHDR') {
    // Colour type 0 is grey and 2 is colour, each with no see-through channel.
    return facts('png', head.readUInt32BE(16), head.readUInt32BE(20), [0, 2].includes(head[25] ?? -1));
  }
  if (head.length >= 10 && ['GIF87a', 'GIF89a'].includes(head.toString('latin1', 0, 6))) {
    return facts('gif', head.readUInt16LE(6), head.readUInt16LE(8));
  }
  if (head.length >= 30 && head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') {
    const kind = head.toString('latin1', 12, 16);
    if (kind === 'VP8 ') return facts('webp', head.readUInt16LE(26) & 0x3fff, head.readUInt16LE(28) & 0x3fff);
    if (kind === 'VP8L') {
      const bits = head.readUInt32LE(21);
      return facts('webp', (bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
    }
    if (kind === 'VP8X') return facts('webp', head.readUIntLE(24, 3) + 1, head.readUIntLE(27, 3) + 1);
    return undefined;
  }
  if (head.length >= 4 && head[0] === 0xff && head[1] === 0xd8) {
    // Segments, each a marker and a length, until the one that starts the frame and holds the size.
    let at = 2;
    while (at + 9 < head.length) {
      if (head[at] !== 0xff) return undefined;
      const marker = head[at + 1] ?? 0;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return facts('jpg', head.readUInt16BE(at + 7), head.readUInt16BE(at + 5));
      }
      at += 2 + head.readUInt16BE(at + 2);
    }
  }
  return undefined;
}
