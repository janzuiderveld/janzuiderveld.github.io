// @vitest-environment node
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = resolve(process.cwd(), 'src');
const list = (dir: string, pattern: RegExp) => readdirSync(join(source, dir), { recursive: true })
  .map(String).filter(name => pattern.test(name)).map(name => join(source, dir, name));

describe('project photos', () => {
  const pages = list('pages', /Page\.tsx$/).map(path => readFileSync(path, 'utf8')).join('\n');
  const imports = [...pages.matchAll(/from '\.\.\/(assets\/[^']+\.(?:png|jpe?g|webp))'/g)].map(match => match[1]);

  it('publishes no file over 3.5 MB', () => {
    for (const path of imports) {
      expect(statSync(join(source, path)).size, path).toBeLessThan(3.5 * 1024 * 1024);
    }
  });

  it('publishes every resized photo as WebP together with its fallback', () => {
    const webps = list('assets', /-web\.webp$/);
    expect(webps).toHaveLength(15);
    for (const path of webps) {
      const name = path.slice(source.length + 1).replace(/\.webp$/, '');
      const files = imports.filter(file => file.startsWith(name + '.'));
      expect(files.map(file => file.slice(name.length)).sort(), name).toEqual([expect.stringMatching(/^\.(png|jpg)$/), '.webp']
        .sort((a, b) => Number(a === '.webp') - Number(b === '.webp')));
    }
  });
});

// The names of an MP4's top-level parts, in file order.
const readParts = (path: string) => {
  const file = openSync(path, 'r');
  const { size } = statSync(path);
  const header = Buffer.alloc(16);
  const parts: string[] = [];
  for (let position = 0; position + 8 <= size;) {
    readSync(file, header, 0, 16, position);
    parts.push(header.toString('latin1', 4, 8));
    const length = header.readUInt32BE(0);
    position += length === 1 ? Number(header.readBigUInt64BE(8)) : length || size;
  }
  closeSync(file);
  return parts;
};

describe('project videos', () => {
  const pages = list('pages', /Page\.tsx$/).map(path => readFileSync(path, 'utf8')).join('\n');
  const videos = [...pages.matchAll(/from '\.\.\/(assets\/[^']+\.(?:mp4|mov|webm|m4v))'/g)].map(match => join(source, match[1]));

  it('publishes MP4 files under 50 MB that can start before they are complete', () => {
    expect(videos).toHaveLength(5);
    for (const path of videos) {
      expect(path).toMatch(/\.mp4$/);
      expect(statSync(path).size, path).toBeLessThan(50 * 1024 * 1024);
      const parts = readParts(path);
      expect(parts.indexOf('moov'), path).toBeGreaterThan(-1);
      expect(parts.indexOf('moov'), path).toBeLessThan(parts.indexOf('mdat'));
    }
  });
});
