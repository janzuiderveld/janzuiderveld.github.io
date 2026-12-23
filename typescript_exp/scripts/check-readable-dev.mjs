import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, preview } from 'vite';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildReadable } from './build-readable.mjs';

test('development navigation serves the same text routes before a production build', async t => {
  const vite = await createServer({
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, open: false, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  await vite.listen();
  const url = 'http://127.0.0.1:' + vite.httpServer.address().port;
  const get = async (path, mime) => {
    const res = await fetch(url + path, { signal: AbortSignal.timeout(10000) });
    assert.equal(res.status, 200, path);
    assert.ok(res.headers.get('content-type').includes(mime), path);
    const raw = await res.text();
    if (path !== '/') assert.ok(!raw.includes('/@vite/client'), path);
    return raw;
  };
  for (const [module, csv] of [
    ['upcomingExhibitions', 'upcoming_exhibitions'],
    ['presentations', 'selected_presentations'],
  ]) {
    const js = await get('/src/utils/' + module + '.ts', 'javascript');
    const asset = js.match(/from ["']([^"']+\.csv\?[^"']+)["']/);
    assert.ok(asset,module);
    const raw = await readFile('public/' + csv + '.csv', 'utf8');
    assert.ok((await get(asset[1], 'javascript')).includes(JSON.stringify(raw)),csv);
  }
  assert.match(await get('/read/essays/', 'text/html'), /Who Serves Whom/);
  assert.match(await get('/read/zh-hans/', 'text/html'), /lang="zh-Hans"/);
  assert.match(await get('/read/nl/index.md', 'text/markdown'), /^# Werken en teksten/);
  const article = await get('/read/essays/who-serves-whom/?preview=1', 'text/html');
  assert.match(article, /<article/);
  assert.match(article, /\/read\/coffee-machine\//);
  assert.match(await get('/read/essays/who-serves-whom/index.md', 'text/markdown'), /^# Who Serves Whom/);
  assert.equal((await fetch(url + '/read/essays')).url, url + '/read/essays/');
  assert.equal((await fetch(url + '/read/essays?from=show?part=2')).url, url + '/read/essays/?from=show?part=2');
  const coffee = await get('/read/coffee-machine/', 'text/html');
  const src = coffee.match(/<img[^>]*src="([^"]+)"/)?.[1];
  assert.ok(src);
  const photo = await fetch(url + src, { method: 'HEAD' });
  assert.match(photo.headers.get('content-type'), /image\//);
  assert.match(await get('/', 'text/html'), /\/read\/essays\/who-serves-whom\//);
  assert.match(await get('/llms.txt', 'text/plain'), /Who Serves Whom/);
  assert.match(await get('/sitemap.xml', 'xml'), /\/read\/coffee-machine\//);
  assert.match(await get('/BingSiteAuth.xml', 'xml'), /<users>\s*<user>[\da-f]{32}<\/user>\s*<\/users>/i);
  assert.match(await get('/read/cv.txt', 'text/plain'), /broadcast cameras/);
  assert.match(await get('/read/thesis-2023.txt', 'text/plain'), /Unraveling Artificial Creativity/);
  const cv = await readFile(new URL('../src/assets/Jan-Zuiderveld-CV.pdf', import.meta.url));
  assert.deepEqual(Buffer.from(await (await fetch(url + '/docs/jzuiderveld_CV.pdf')).arrayBuffer()), cv);
  assert.match(await get('/robots.txt', 'text/plain'), /Sitemap:/);
  assert.ok(JSON.parse(await get('/read/catalog.json', 'application/json')).pages.length > 20);
  assert.equal((await fetch(url + '/read/private-project/')).status, 404);
  for (const path of ['/coffee', '/coffee?photo=1', '/coffee/', '/audio-guide']) {
    const page = await fetch(url + path);
    assert.equal(page.status, 200, path);
    assert.match(await page.text(), /src="\/src\/main\.tsx/, path);
  }
  assert.equal((await fetch(url + '/no-such-page')).status, 404);
  assert.equal((await fetch(url + '/read/%2e%2e%2fpackage.json')).status, 404);
  assert.equal((await fetch(url + '/docs/jzuiderveld_CV.pdf?utm_source=chatgpt.com', {method:'HEAD'})).headers.get('content-type'), 'application/pdf');
  assert.equal((await fetch(url + '/docs/Jan_Thesis_MMu.pdf', {method:'HEAD'})).headers.get('content-type'), 'application/pdf');
});

test('preview distinguishes published documents from missing pages and preserves canonical directories', async t => {
  const out = await mkdtemp(join(tmpdir(), 'warana-preview-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await writeFile(join(out, 'index.html'), await readFile(new URL('../index.html', import.meta.url)));
  await buildReadable(out);
  const server = await preview({
    logLevel: 'error',
    build: { outDir: out },
    preview: { host: '127.0.0.1', port: 0, open: false },
  });
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.httpServer.address().port;
  const get = path => fetch(base + path, {signal: AbortSignal.timeout(6000)});
  for (const path of ['/', '/#guide', '/coffee', '/coffee/', '/guide?photo=1']) {
    assert.match(await (await get(path)).text(), /id="root"/, path);
  }
  for (const path of ['/no-such-page', '/read/unlisted-page/', '/read/no-such-page', '/read/essays/gone/index.md', '/docs/missing.pdf']) {
    const missing = await get(path);
    assert.equal(missing.status,404,path);
    const errorPage = await missing.text();
    assert.match(errorPage,/name="robots" content="noindex"/);
    assert.match(errorPage,/href="\/"/);
    assert.doesNotMatch(errorPage,/href="\/read\//);
  }
  for(const path of ['/read','/read/essays','/read/essays/who-serves-whom']) {
    const normal = await get(path + '?utm_source=chatgpt.com&ref=show?part=2');
    assert.equal(normal.url, base + path + '/?utm_source=chatgpt.com&ref=show?part=2');
    assert.equal(normal.status,200);
    assert.match(await normal.text(), /Who Serves Whom/);
  }
  assert.match(await (await get('/read/coffee-machine/index.md')).text(),/^# Coffee Machine/);
  for (const address of ['/read/cv.txt','/read/thesis-2023.txt']) {
    const res = await get(address);
    assert.equal(res.status,200);
    assert.match(res.headers.get('content-type'),/^text\/plain/);
    assert.match(await res.text(),/Jan Zuiderveld/);
  }
  assert.equal((await get('/docs/jzuiderveld_CV.pdf')).headers.get('content-type'), 'application/pdf');
});
