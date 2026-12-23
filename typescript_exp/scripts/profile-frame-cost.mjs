// Main-thread and raster cost of one ASCII frame, split by browser stage.
// Usage: PROFILE_URL=http://localhost:8000 PROFILE_THROTTLE=6 node scripts/profile-frame-cost.mjs
import { chromium } from 'playwright';

const base = process.env.PROFILE_URL || 'http://localhost:8000';
const throttle = Number(process.env.PROFILE_THROTTLE || 6);
const only = process.env.PROFILE_ONLY;
const seconds = Number(process.env.PROFILE_SECONDS || 2);
const VIEWS = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  laptop: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  hd: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }
};
const SCENARIOS = [
  ['phone', '/', 'idle'], ['phone', '/', 'scroll'], ['phone', '/coffee', 'scroll'],
  ['laptop', '/', 'idle'], ['laptop', '/', 'move'], ['laptop', '/', 'scroll'], ['laptop', '/coffee', 'idle'],
  ['hd', '/', 'idle'], ['hd', '/', 'scroll']
];
// Self time by stage. Nested events are subtracted from their parents.
const STAGE = {
  UpdateLayoutTree: 'style', Layout: 'layout', PrePaint: 'paint', Paint: 'paint', Layerize: 'paint',
  UpdateLayer: 'paint', Commit: 'paint', CompositeLayers: 'paint',
  FireAnimationFrame: 'script', FunctionCall: 'script', EventDispatch: 'script', TimerFire: 'script',
  RunMicrotasks: 'script', EvaluateScript: 'script',
  MinorGC: 'gc', MajorGC: 'gc', 'V8.GCScavenger': 'gc'
};
const stream = async (cdp, handle) => {
  let data = '';
  for (;;) {
    const part = await cdp.send('IO.read', { handle });
    data += part.data;
    if (part.eof) break;
  }
  return JSON.parse(data).traceEvents;
};
const summarise = (events, frames) => {
  const main = events.find(e => e.name === 'thread_name' && e.args.name === 'CrRendererMain'
    && events.some(o => o.name === 'FireAnimationFrame' && o.pid === e.pid && o.tid === e.tid));
  const totals = { script: 0, gc: 0, style: 0, layout: 0, paint: 0, raster: 0 };
  const complete = events.filter(e => e.ph === 'X' && e.dur && main && e.pid === main.pid && e.tid === main.tid && STAGE[e.name])
    .sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const stack = [];
  for (const event of complete) {
    while (stack.length && stack[stack.length - 1].ts + stack[stack.length - 1].dur <= event.ts) stack.pop();
    if (stack.length) totals[STAGE[stack[stack.length - 1].name]] -= event.dur;
    totals[STAGE[event.name]] += event.dur;
    stack.push(event);
  }
  for (const event of events) if (event.ph === 'X' && event.name === 'RasterTask') totals.raster += event.dur;
  return Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, +(v / 1000 / frames).toFixed(2)]));
};

const browser = await chromium.launch({ channel: process.env.PROFILE_CHANNEL });
const rows = [];
try {
  for (const [view, route, mode] of SCENARIOS) {
    const name = `${view} ${route} ${mode}`;
    if (only && !new RegExp(only).test(name)) continue;
    const context = await browser.newContext(VIEWS[view]);
    await context.addInitScript(() => {
      sessionStorage.setItem('homeIntroRippleSeen', 'true');
      sessionStorage.setItem('sessionInitialized', 'true');
      sessionStorage.removeItem('needsWhiteIn');
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(`${base}/#${route}`, { waitUntil: 'load' });
    await page.waitForTimeout(2300);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const pre = document.querySelector('pre');
      window.__frames = 0;
      window.__gaps = [];
      let last = performance.now();
      new MutationObserver(() => {
        const now = performance.now();
        window.__gaps.push(now - last);
        last = now;
        window.__frames++;
      }).observe(pre, { childList: true, characterData: true, subtree: true });
    });
    await cdp.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: {
      includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', '__metadata'] } });
    const start = await page.evaluate(() => { window.__frames = 0; window.__gaps = []; return performance.now(); });
    await page.evaluate(async ({ mode, seconds }) => {
      const pre = document.querySelector('pre');
      const until = performance.now() + seconds * 1000;
      let step = 0;
      while (performance.now() < until) {
        step++;
        if (mode === 'scroll') {
          const down = Math.floor(step / 40) % 2 === 0;
          pre.dispatchEvent(new WheelEvent('wheel', { deltaY: down ? 45 : -45, bubbles: true, cancelable: true }));
        }
        if (mode === 'move') {
          window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true,
            clientX: innerWidth * (0.5 + 0.35 * Math.cos(step / 25)), clientY: innerHeight * (0.5 + 0.35 * Math.sin(step / 25)) }));
        }
        await new Promise(resolve => setTimeout(resolve, 16));
      }
    }, { mode, seconds });
    const result = await page.evaluate(started => ({
      frames: window.__frames, elapsed: performance.now() - started,
      p95: window.__gaps.sort((a, b) => a - b)[Math.floor(window.__gaps.length * 0.95)],
      heap: performance.memory?.usedJSHeapSize
    }), start);
    const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
    await cdp.send('Tracing.end');
    const events = await stream(cdp, (await done).stream);
    const cost = summarise(events, Math.max(1, result.frames));
    const main = +(cost.script + cost.gc + cost.style + cost.layout + cost.paint).toFixed(2);
    rows.push({ scenario: name, fps: +(result.frames / result.elapsed * 1000).toFixed(1), p95ms: +result.p95.toFixed(1), mainMs: main, ...cost });
    await context.close();
  }
} finally {
  await browser.close();
}
console.table(rows);
if (process.env.PROFILE_OUT) await (await import('node:fs/promises')).writeFile(process.env.PROFILE_OUT, JSON.stringify(rows, null, 2));
