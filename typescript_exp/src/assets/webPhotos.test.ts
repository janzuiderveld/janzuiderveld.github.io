// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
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
