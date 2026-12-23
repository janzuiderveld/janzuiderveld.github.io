// Pages open at their own address, old '#' links end up at the right one, and
// links, Back and reload behave. PREVIEW_URL checks the live site instead.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';

const base = process.env.PREVIEW_URL || 'http://localhost:8000';
const engines = (process.env.CHECK_ENGINES || 'chrome,firefox,webkit').split(',');
const { pages, aliases } = JSON.parse(await readFile(new URL('../src/assets/site-pages.json', import.meta.url), 'utf8'));

// The host answers every address itself, so links also work in previews and without scripts.
await Promise.all([...pages, ...Object.keys(aliases)].map(async address => {
  const expected = `https://warana.xyz${aliases[address] ?? address}`;
  for (const form of address === '/' ? ['/', '/index.html'] : [address, `${address}/`, `${address}?photo=1`]) {
    const response = await fetch(base + form, { signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200, form);
    assert.ok((await response.text()).includes(`<link rel="canonical" href="${expected}"`), `${form} names ${expected}`);
  }
}));
assert.equal((await fetch(`${base}/no-such-page`)).status, 404);
console.log(`host: ${pages.length} pages and ${Object.keys(aliases).length} other names answer`);

const painted = page => page.waitForFunction(() => document.querySelector('pre')?.textContent.length > 200, null, { timeout: 15000 });
const shows = (page, address) => page.waitForFunction(
  expected => location.pathname + location.search + location.hash === expected, address, { timeout: 15000 }
).catch(async () => assert.equal(new URL(page.url()).href.slice(new URL(page.url()).origin.length), address));

const check = async name => {
  const browser = await (name === 'chrome' ? chromium.launch({ channel: 'chrome' }) : { firefox, webkit }[name].launch());
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(() => { if (window === top && location.protocol !== 'about:') sessionStorage.setItem('homeIntroRippleSeen', 'true'); });
  // The film player reports errors of its own on a page without https.
  await context.route('https://player.vimeo.com/**', route => route.abort());
  const open = async work => {
    const page = await context.newPage();
    const problems = [];
    let documents = 0;
    page.on('pageerror', error => problems.push(error.message));
    page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++; });
    await work(page, () => documents);
    assert.deepEqual(problems, [], name);
    await page.close();
  };
  // The text of a page once it has settled, without the moving background.
  const links = page => page.locator('[data-link-overlay]').evaluateAll(nodes => [...new Set(nodes.map(node => node.dataset.href))].sort());

  await Promise.all([
    open(async page => {
      for (const [old, address] of [
        ['/#/', '/'], ['/#coffee', '/coffee'], ['/#/coffee', '/coffee'], ['/#guide', '/guide'], ['/#/Fish/', '/fish'],
        ['/#/audio-guide', '/guide'], ['/#/no-such-page', '/construction'], ['/coffee/', '/coffee'], ['/index.html', '/'],
        ['/?utm_source=mail#/about', '/about?utm_source=mail']
      ]) {
        await page.goto('about:blank');
        await page.goto(base + old);
        await shows(page, address);
        await painted(page);
        const forwarded = await links(page);
        await page.goto(base + address);
        await painted(page);
        assert.deepEqual(await links(page), forwarded, `${name}: ${old} shows ${address}`);
      }
    }),
    open(async (page, documents) => {
      // An old link opened in a tab that shows the site, then Back.
      await page.goto(`${base}/`);
      await painted(page);
      await page.evaluate(() => { location.hash = '#/microwave'; });
      await shows(page, '/microwave');
      await page.waitForFunction(() => document.querySelector('link[rel="canonical"]').href.endsWith('/microwave'));
      await page.goBack();
      await shows(page, '/');
      // A link on the page switches in place, and survives a reload.
      await page.waitForTimeout(1500);
      const about = await page.locator('[data-link-overlay][data-href="/about"]').first().boundingBox();
      await page.mouse.click(about.x + about.width / 2, about.y + about.height * 0.3);
      await shows(page, '/about');
      await painted(page);
      // About has plain links instead of the animated ones. Use the mouse, then the keyboard.
      const home = page.locator('nav[aria-label="About"] a[href="/"]').first();
      const box = await home.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await shows(page, '/');
      await page.goBack();
      await shows(page, '/about');
      await painted(page);
      await home.focus();
      await page.keyboard.press('Enter');
      await shows(page, '/');
      await page.goBack();
      await shows(page, '/about');
      await painted(page);
      assert.equal(documents(), 1, `${name}: links switch without loading a document`);
      // Playwright's own reload adds a history entry in Firefox. A visitor's does not.
      await Promise.all([page.waitForEvent('load'), page.evaluate(() => { location.reload(); })]);
      await shows(page, '/about');
      await painted(page);
      await page.goBack();
      await shows(page, '/');
      await painted(page);
    }),
    open(async page => {
      // Photo mode from an old link, and from the link on the page.
      await page.goto(`${base}/#guide?photo=1`);
      await shows(page, '/guide?photo=1');
      await page.waitForSelector('[data-photorealistic-visible="true"]', { state: 'attached', timeout: 15000 });
      await page.goto(`${base}/fish`);
      await painted(page);
      await page.waitForTimeout(1500);
      const visuals = await page.locator('[data-link-overlay][data-href="/fish?photo=1"]').first().boundingBox();
      await page.mouse.click(visuals.x + visuals.width / 2, visuals.y + visuals.height * 0.3);
      await page.waitForSelector('[data-photorealistic-visible="true"]', { state: 'attached', timeout: 15000 });
      await shows(page, '/fish?photo=1');
      await page.waitForTimeout(1500);
      await page.mouse.click(20, 400);
      await shows(page, '/fish');
    }),
    open(async page => {
      // Cmd/Ctrl-click opens a new tab and leaves this one alone.
      await page.goto(`${base}/`);
      await painted(page);
      await page.waitForTimeout(1500);
      const about = await page.locator('[data-link-overlay][data-href="/about"]').first().boundingBox();
      const [tab] = await Promise.all([
        context.waitForEvent('page', { timeout: 8000 }),
        page.evaluate(({ x, y }) => document.elementFromPoint(x, y).dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, metaKey: true })
        ), { x: about.x + about.width / 2, y: about.y + about.height * 0.3 })
      ]);
      await tab.waitForURL(`${base}/about`);
      await page.waitForTimeout(1300);
      await shows(page, '/');
      await tab.close();
    })
  ]);
  console.log(`${name}: old links, page links, Back, reload, photo mode and new tabs passed`);
  // Chrome can start its updater, which keeps close() waiting long after Chrome is gone.
  await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 5000))]);
};
const results = await Promise.allSettled(engines.map(check));
results.filter(result => result.status === 'rejected').forEach(result => console.error(result.reason));
process.exit(results.every(result => result.status === 'fulfilled') ? 0 : 1);
