import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TAR_MTIME, TarError, createTar } from '../src/sandbox/tar';

const BLOCK = 512;
const text = (value: string) => Buffer.from(value, 'utf8');

interface Entry {
  name: string;
  prefix: string;
  type: string;
  size: number;
  mode: number;
  uid: number;
  gid: number;
  mtime: number;
  data: Buffer;
  header: Buffer;
}

const field = (block: Buffer, start: number, length: number): string =>
  block.toString('latin1', start, start + length).replace(/\0.*$/s, '');

/** An independent, minimal ustar reader used to check the writer. */
function readTar(archive: Buffer): { entries: Entry[]; trailer: Buffer } {
  const entries: Entry[] = [];
  let offset = 0;
  while (offset + BLOCK <= archive.length) {
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    const size = Number.parseInt(field(header, 124, 12), 8);
    entries.push({
      name: field(header, 0, 100),
      prefix: field(header, 345, 155),
      type: String.fromCharCode(header[156] ?? 0),
      size,
      mode: Number.parseInt(field(header, 100, 8), 8),
      uid: Number.parseInt(field(header, 108, 8), 8),
      gid: Number.parseInt(field(header, 116, 8), 8),
      mtime: Number.parseInt(field(header, 136, 12), 8),
      data: archive.subarray(offset + BLOCK, offset + BLOCK + size),
      header,
    });
    offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
  }
  return { entries, trailer: archive.subarray(offset) };
}

const fullPath = (entry: Entry) => (entry.prefix === '' ? entry.name : `${entry.prefix}/${entry.name}`);

describe('createTar', () => {
  it('writes 512-byte blocks and ends with two zero blocks', () => {
    for (const size of [0, 1, 511, 512, 513, 5000]) {
      const archive = createTar([{ path: 'a.txt', data: Buffer.alloc(size, 0x61) }]);
      expect(archive.length % BLOCK).toBe(0);
      expect(archive.length).toBe(BLOCK + Math.ceil(size / BLOCK) * BLOCK + 2 * BLOCK);
      const { entries, trailer } = readTar(archive);
      expect(entries).toHaveLength(1);
      expect(trailer.length).toBe(2 * BLOCK);
      expect(trailer.every((byte) => byte === 0)).toBe(true);
      expect(entries[0]?.data.equals(Buffer.alloc(size, 0x61))).toBe(true);
    }
  });

  it('writes a correct ustar header checksum', () => {
    const { entries } = readTar(
      createTar([
        { path: 'Main.java', data: text('class Main {}') },
        { path: 'dir/sub/file.txt', data: text('x') },
      ]),
    );
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      const header = Buffer.from(entry.header);
      const stored = Number.parseInt(field(header, 148, 6), 8);
      // Field layout: six octal digits, NUL, space.
      expect(header[154]).toBe(0);
      expect(header[155]).toBe(0x20);
      header.fill(0x20, 148, 156);
      let sum = 0;
      for (const byte of header) sum += byte;
      expect(stored).toBe(sum);
      expect(header.toString('latin1', 257, 263)).toBe('ustar\0');
      expect(header.toString('latin1', 263, 265)).toBe('00');
    }
  });

  it('emits parent directories before their files, once each', () => {
    const { entries } = readTar(
      createTar([
        { path: 'com/acme/util/Text.java', data: text('a') },
        { path: 'com/acme/App.java', data: text('b') },
        { path: 'Main.java', data: text('c') },
      ]),
    );
    expect(entries.map((entry) => `${entry.type}:${fullPath(entry)}`)).toEqual([
      '0:Main.java',
      '5:com/',
      '5:com/acme/',
      '0:com/acme/App.java',
      '5:com/acme/util/',
      '0:com/acme/util/Text.java',
    ]);
  });

  it('only ever writes regular files and directories, owned by the sandbox user', () => {
    const { entries } = readTar(
      createTar([
        { path: 'a/b.txt', data: text('x') },
        { path: '.nx/stdin', data: text('') },
      ]),
    );
    for (const entry of entries) {
      expect(['0', '5']).toContain(entry.type);
      expect(entry.mode).toBe(entry.type === '5' ? 0o755 : 0o644);
      expect(entry.uid).toBe(65_534);
      expect(entry.gid).toBe(65_534);
      expect(entry.mtime).toBe(TAR_MTIME);
      // linkname must be empty: no links of any kind
      expect(field(entry.header, 157, 100)).toBe('');
    }
  });

  it('is deterministic and independent of input order', () => {
    const a = { path: 'a.txt', data: text('1') };
    const b = { path: 'z/b.txt', data: text('2') };
    expect(createTar([a, b]).equals(createTar([b, a]))).toBe(true);
    expect(createTar([a, b]).equals(createTar([a, b]))).toBe(true);
  });

  it('splits long paths into prefix and name', () => {
    const long = `${'d'.repeat(60)}/${'e'.repeat(60)}/${'f'.repeat(50)}.txt`;
    expect(long.length).toBeGreaterThan(100);
    const { entries } = readTar(createTar([{ path: long, data: text('deep') }]));
    const file = entries.find((entry) => entry.type === '0');
    expect(file).toBeDefined();
    expect(file && fullPath(file)).toBe(long);
    expect(file?.name.length).toBeLessThanOrEqual(100);
    expect(file?.prefix.length).toBeLessThanOrEqual(155);
    expect(file?.data.toString()).toBe('deep');
  });

  it('refuses paths that ustar cannot represent rather than truncating them', () => {
    const unsplittable = `${'x'.repeat(60)}/${'y'.repeat(100)}/${'z'.repeat(38)}`;
    expect(unsplittable.length).toBe(200);
    expect(() => createTar([{ path: unsplittable, data: text('') }])).toThrow(TarError);
  });

  it.each(['/etc/passwd', '../up', 'a/../b', 'a//b', 'a/./b', 'dir/', '', 'sp ace', 'back\\slash', 'nul\0byte'])(
    'refuses the unsafe path %j',
    (path) => {
      expect(() => createTar([{ path, data: text('x') }])).toThrow(TarError);
    },
  );

  it('refuses duplicates and file/directory collisions', () => {
    expect(() =>
      createTar([
        { path: 'a', data: text('1') },
        { path: 'a', data: text('2') },
      ]),
    ).toThrow(/duplicate/);
    expect(() =>
      createTar([
        { path: 'a', data: text('1') },
        { path: 'a/b', data: text('2') },
      ]),
    ).toThrow(/both a file and a directory/);
  });
});

function systemTarWorks(): boolean {
  try {
    return spawnSync('tar', ['--version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true }).status === 0;
  } catch {
    return false;
  }
}

describe('createTar against the system tar', () => {
  it.skipIf(!systemTarWorks())('extracts to exactly the files that went in', () => {
    const long = `${'d'.repeat(60)}/${'e'.repeat(60)}/${'f'.repeat(50)}.txt`;
    const files = [
      { path: 'Main.java', data: text('public class Main {}\n') },
      { path: 'com/acme/App.java', data: text('package com.acme;\n') },
      { path: 'data/empty.txt', data: Buffer.alloc(0) },
      { path: 'data/binary.bin', data: Buffer.from([0, 1, 2, 255, 254, 10, 13]) },
      { path: 'data/block.bin', data: Buffer.alloc(1024, 7) },
      { path: '.nx/stdin', data: text('42\n') },
      { path: long, data: text('deep\n') },
    ];
    const root = mkdtempSync(join(tmpdir(), 'nx-tar-'));
    try {
      // Relative archive name + cwd: GNU tar treats "C:\…" as a remote host.
      writeFileSync(join(root, 'in.tar'), createTar(files));
      const out = join(root, 'out');
      mkdirSync(out);
      const listed = spawnSync('tar', ['-tf', 'in.tar'], { cwd: root, encoding: 'utf8', windowsHide: true });
      expect(listed.status).toBe(0);
      const extracted = spawnSync('tar', ['-xf', 'in.tar', '-C', 'out'], {
        cwd: root,
        encoding: 'utf8',
        windowsHide: true,
      });
      expect(extracted.stderr).toBe('');
      expect(extracted.status).toBe(0);

      for (const file of files) {
        expect(readFileSync(join(out, ...file.path.split('/'))).equals(file.data)).toBe(true);
      }
      const walk = (dir: string, base = ''): string[] =>
        readdirSync(dir).flatMap((name) => {
          const relative = base === '' ? name : `${base}/${name}`;
          return statSync(join(dir, name)).isDirectory() ? walk(join(dir, name), relative) : [relative];
        });
      expect(walk(out).sort()).toEqual(files.map((file) => file.path).sort());
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
