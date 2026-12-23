// Frame rate and processor time per drawn ASCII frame in Chromium, WebKit and
// Firefox. The time covers every process of the browser, painting included.
import { execFileSync } from 'node:child_process';
import * as playwright from 'playwright';

const urls = (process.env.PROFILE_URLS || 'http://localhost:8001,http://localhost:8000').split(',');
const engines = (process.env.PROFILE_ENGINES || 'chromium,webkit,firefox').split(',');
const seconds = Number(process.env.PROFILE_SECONDS || 1.5);
const only = process.env.PROFILE_ONLY;
const views = [
  { name: 'phone', width: 390, height: 844, scale: 3, routes: ['/', '/coffee'] },
  { name: 'laptop', width: 1440, height: 800, scale: 2, routes: ['/'] },
  { name: '1080p', width: 1920, height: 1080, scale: 1, routes: ['/'] },
];

// Processor time of all Playwright browsers in ms: run one engine at a time.
const cpuTime = engine => execFileSync('ps', ['-axo', 'time=,comm='], { encoding: 'utf8' }).split('\n')
  .filter(line => line.includes(`ms-playwright/${engine}`))
  .reduce((total, line) => {
    const [minutes, rest] = line.trim().split(/\s+/)[0].split(':');
    return total + (Number(minutes) * 60 + Number(rest)) * 1000;
  }, 0);

const measure = async (page, action) => page.evaluate(async ([action, ms]) => {
  const pre = document.querySelector('pre');
  const { innerWidth: width, innerHeight: height } = window;
  let drawn = 0;
  let changed = false;
  const observer = new MutationObserver(() => { changed = true; });
  observer.observe(pre, { childList: true, characterData: true, subtree: true });
  const gaps = [];
  const start = performance.now();
  let last = start;
  for (let frame = 0; performance.now() - start < ms; frame++) {
    if (action === 'scroll') {
      const deltaY = Math.floor(frame / 40) % 2 ? -45 : 45;
      pre.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
    } else if (action === 'mouse') {
      const event = { clientX: width * (0.5 + 0.35 * Math.sin(frame / 14)), clientY: height * (0.5 + 0.35 * Math.cos(frame / 11)), bubbles: true };
      pre.dispatchEvent(new MouseEvent('mousemove', event));
    }
    await new Promise(requestAnimationFrame);
    const now = performance.now();
    gaps.push(now - last);
    last = now;
    if (changed) drawn++;
    changed = false;
  }
  observer.disconnect();
  gaps.sort((a, b) => a - b);
  return { drawn, fps: Math.round(drawn / (performance.now() - start) * 1000), slow: Math.round(gaps[Math.floor(gaps.length * 0.95)]) };
}, [action, seconds * 1000]);

for (const engine of engines) {
  const browser = await playwright[engine].launch();
  console.log(`${engine} ${browser.version()}`);
  for (const view of views) for (const route of view.routes) {
    if (only && !`${view.name} ${route}`.includes(only)) continue;
    const results = [];
    for (const url of urls) {
      const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.scale });
      const page = await context.newPage();
      await page.addInitScript(() => sessionStorage.setItem('homeIntroRippleSeen', 'true'));
      await page.goto(`${url}/#${route}`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.querySelector('pre')?.textContent.trim().length > 200);
      await page.waitForTimeout(1800);
      const result = {};
      for (const action of ['idle', 'scroll', 'mouse']) {
        const before = cpuTime(engine);
        result[action] = await measure(page, action);
        result[action].cpu = (cpuTime(engine) - before) / result[action].drawn;
      }
      results.push(result);
      await context.close();
    }
    for (const action of ['idle', 'scroll', 'mouse']) {
      console.log(`  ${`${view.name} ${route} ${action}`.padEnd(24)} ${results.map(r => `${String(r[action].fps).padStart(3)} fps ${r[action].cpu.toFixed(1).padStart(5)} ms/frame`).join('  →  ')}`);
    }
  }
  await browser.close();
}
