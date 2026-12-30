/**
 * Minimal, deterministic ustar (POSIX.1-1988) writer.
 *
 * Only what the sandbox needs: regular files and the directories that contain
 * them. There is deliberately no way to emit a symlink, hard link, device or
 * absolute path — the archive is extracted next to untrusted code, and an
 * archive format feature we cannot produce is one we never have to defend.
 */

const BLOCK = 512;
const NAME_MAX = 100;
const PREFIX_MAX = 155;
/** Fixed timestamp (2025-01-01T00:00:00Z) so identical input gives identical bytes. */
export const TAR_MTIME = 1_735_689_600;
/** Files are extracted by, and owned by, the unprivileged sandbox user. */
const OWNER_ID = 65_534;
const FILE_MODE = 0o644;
const DIR_MODE = 0o755;

export interface TarFile {
  /** Relative POSIX path. */
  readonly path: string;
  readonly data: Uint8Array;
}

export class TarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TarError';
  }
}

/**
 * Independent of the request schema on purpose: this is the last check before a
 * path is written into an archive, so it must hold even if a caller skipped
 * validation.
 */
function assertSafePath(path: string): void {
  if (path.length === 0) throw new TarError('empty path');
  if (!/^[A-Za-z0-9._/-]+$/.test(path)) throw new TarError(`unsupported characters in path "${path}"`);
  if (path.startsWith('/')) throw new TarError(`absolute path "${path}"`);
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new TarError(`unsafe path "${path}"`);
    }
  }
}

/** Split a path into ustar `prefix` and `name` fields. */
function splitName(path: string): { name: string; prefix: string } {
  if (path.length <= NAME_MAX) return { name: path, prefix: '' };
  // Prefer the longest prefix; the fields are joined with "/" on extraction.
  for (let index = Math.min(path.length - 2, PREFIX_MAX); index > 0; index -= 1) {
    if (path[index] !== '/') continue;
    const name = path.slice(index + 1);
    if (name.length > 0 && name.length <= NAME_MAX) return { name, prefix: path.slice(0, index) };
  }
  throw new TarError(`path is too long for a tar archive: "${path}"`);
}

function writeOctal(block: Buffer, offset: number, width: number, value: number): void {
  // width-1 zero-padded octal digits followed by NUL.
  const digits = value.toString(8).padStart(width - 1, '0');
  if (digits.length > width - 1) throw new TarError('numeric field overflow');
  block.write(digits, offset, width - 1, 'ascii');
  block[offset + width - 1] = 0;
}

function header(path: string, size: number, type: 'file' | 'dir'): Buffer {
  const block = Buffer.alloc(BLOCK);
  const { name, prefix } = splitName(path);
  block.write(name, 0, NAME_MAX, 'ascii');
  writeOctal(block, 100, 8, type === 'dir' ? DIR_MODE : FILE_MODE);
  writeOctal(block, 108, 8, OWNER_ID);
  writeOctal(block, 116, 8, OWNER_ID);
  writeOctal(block, 124, 12, size);
  writeOctal(block, 136, 12, TAR_MTIME);
  block.fill(0x20, 148, 156); // checksum field counts as spaces while summing
  block[156] = type === 'dir' ? 0x35 /* '5' */ : 0x30 /* '0' */;
  block.write('ustar\0', 257, 6, 'latin1');
  block.write('00', 263, 2, 'ascii');
  block.write(prefix, 345, PREFIX_MAX, 'ascii');

  let sum = 0;
  for (const byte of block) sum += byte;
  // Conventional layout: six octal digits, NUL, space.
  block.write(sum.toString(8).padStart(6, '0'), 148, 6, 'ascii');
  block[154] = 0;
  block[155] = 0x20;
  return block;
}

/**
 * Build an archive containing `files` and every directory above them. Output is
 * sorted by path and uses a fixed mtime, so it depends only on the input.
 */
export function createTar(files: readonly TarFile[]): Buffer {
  const byPath = new Map<string, Uint8Array>();
  for (const file of files) {
    assertSafePath(file.path);
    if (byPath.has(file.path)) throw new TarError(`duplicate path "${file.path}"`);
    byPath.set(file.path, file.data);
  }

  const blocks: Buffer[] = [];
  const directories = new Set<string>();
  const sorted = [...byPath.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const path of sorted) {
    const segments = path.split('/');
    for (let depth = 1; depth < segments.length; depth += 1) {
      const directory = segments.slice(0, depth).join('/');
      if (byPath.has(directory)) throw new TarError(`"${directory}" is both a file and a directory`);
      if (directories.has(directory)) continue;
      directories.add(directory);
      blocks.push(header(`${directory}/`, 0, 'dir'));
    }
    const data = byPath.get(path) ?? new Uint8Array(0);
    blocks.push(header(path, data.byteLength, 'file'));
    if (data.byteLength > 0) {
      blocks.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
      const remainder = data.byteLength % BLOCK;
      if (remainder !== 0) blocks.push(Buffer.alloc(BLOCK - remainder));
    }
  }

  blocks.push(Buffer.alloc(BLOCK * 2)); // end-of-archive marker: two zero blocks
  return Buffer.concat(blocks);
}
