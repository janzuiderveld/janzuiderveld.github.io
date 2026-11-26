import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildReadable, parseCsv, renderInline } from './build-readable.mjs';

test('CSV preserves quoted commas, escaped quotes and multiline fields', () => {
  assert.deepEqual(parseCsv('title,venue\r\n"A, B","""C""\nD"\r\n'), [{title: 'A, B', venue: '"C"\nD'}]);
});

test('inline copy preserves links and escapes markup, not scripts', () => {
  assert.equal(renderInline('[[Credit]](https://example.org/a?x=1&y=2) //work// <b>'), '<a href="https://example.org/a?x=1&amp;y=2">Credit</a> <em>work</em> &lt;b&gt;');
  assert.equal(renderInline('[bad](javascript:alert)'), 'bad');
});

test('all editorial routes generate equivalent HTML and source Markdown', async t => {
  const out = await mkdtemp(join(tmpdir(), 'warana-readable-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await writeFile(join(out, 'robots.txt'), 'User-agent: GPTBot\nDisallow: /\n');
  const pages = await buildReadable(out);
  assert.equal(pages.length, 18);
  const read = name => readFile(join(out, name), 'utf8');
  const index = await read('read/index.html');
  const sitemap = await read('sitemap.xml');
  const inventory = JSON.parse(await read('read/catalog.json'));
  for (const { slug, url, markdown, indexable, title } of inventory.pages) {
    const prefix = slug ? `read/${slug}/` : 'read/';
    const html = await read(prefix + 'index.html');
    assert.ok(html.includes(`rel="canonical" href="${url}"`));
    assert.ok(html.includes('href="index.md"'));
    assert.ok(!html.includes('<script'));
    assert.ok((await read(prefix + 'index.md')).startsWith('# ' + title));
    assert.ok(markdown.endsWith(prefix + 'index.md'));
    assert.equal(sitemap.includes(url + '</loc>'), indexable);
    if (slug) assert.ok(index.includes(`href="/${prefix}"`));
  }
  assert.match(await read('read/coffee-machine/index.html'), /You thanked it. You meant it./);
  assert.match(await read('read/biodiesellm/index.md'), /Initiated by Gökay Atabek/);
  assert.match(await read('read/vending-machine-organoid/index.html'), /Xinyi Zhang/);
  assert.match(await read('read/about/index.html'), /Selected publications/);
  assert.match(await read('llms-full.txt'), /November|You thanked it/);
  assert.match(await read('robots.txt'), /^User-agent: GPTBot\nDisallow: \/\n\nSitemap:/);
  assert.ok(!JSON.stringify(inventory).includes('old_text'));
});
