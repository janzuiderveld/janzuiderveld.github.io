// Proves that two builds draw the same characters on every frame.
// A virtual clock drives timers, rAF, Date and Math.random, so both builds see
// identical time and input. Serve the reference on 8001 and the candidate on 8000.
import { chromium, firefox, webkit } from 'playwright';
import assert from 'node:assert/strict';

const before = process.env.PARITY_BEFORE || 'http://localhost:8001';
const after = process.env.PARITY_AFTER || 'http://localhost:8000';
const engines = (process.env.PARITY_ENGINES || 'chromium,webkit,firefox').split(',');
const only = process.env.PARITY_ONLY;
const workers = Number(process.env.PARITY_WORKERS || 4);

const install = seedRipple => {
  if (!seedRipple) sessionStorage.setItem('homeIntroRippleSeen', 'true');
  let now = 1000;
  let random = 123456789;
  let nextId = 1;
  let frames = new Map();
  const timers = new Map();
  const realTimeout = window.setTimeout.bind(window);
  const epoch = 1800000000000;
  Math.random = () => { random = (Math.imul(random, 1103515245) + 12345) & 0x7fffffff; return random / 0x7fffffff; };
  Date.now = () => epoch + Math.floor(now);
  performance.now = () => now;
  window.requestAnimationFrame = callback => { frames.set(nextId, callback); return nextId++; };
  window.cancelAnimationFrame = id => { frames.delete(id); };
  window.setTimeout = (callback, delay = 0, ...args) => {
    timers.set(nextId, { at: now + Math.max(0, delay || 0), callback, args });
    return nextId++;
  };
  window.clearTimeout = id => { timers.delete(id); };
  // React schedules renders through a MessageChannel. Deliver those messages
  // here, so that every render lands before the next frame in every engine.
  const messages = [];
  window.MessageChannel = class {
    port1 = { onmessage: null };
    port2 = { postMessage: data => messages.push(() => this.port1.onmessage?.({ data })) };
  };
  let requests = 0;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    requests++;
    try { return await realFetch(...args); } finally { requests--; }
  };
  const settle = async (quietTurns = 3, turnMs = 0) => {
    for (let quiet = 0; quiet < quietTurns; quiet++) {
      if (requests) quiet = 0;
      while (messages.length) {
        messages.shift()();
        await null;
        quiet = 0;
      }
      await new Promise(resolve => realTimeout(resolve, turnMs));
    }
  };
  // Scripts and CSV files arrive in real time while the page clock stands still.
  // Builds from before December 2026 keep the page behind a hash.
  window.__place = () => (location.hash ? location.hash.replace(/^#\/?/, '/') : location.pathname + location.search);
  window.__load = () => settle(20, 20);
  window.__step = async ms => {
    const target = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      timers.delete(due[0]);
      now = Math.max(now, due[1].at);
      if (typeof due[1].callback === 'function') due[1].callback(...due[1].args);
      await settle();
    }
    now = target;
    const current = frames;
    frames = new Map();
    for (const [id, callback] of current) if (!frames.has(id)) callback(now);
    await settle();
  };
  // Structure-independent view of the drawing: characters plus their styling.
  window.__snapshot = () => {
    const pre = document.querySelector('pre');
    if (!pre) return 'no pre';
    const styled = [...pre.querySelectorAll('a, span[style]')].map(node => {
      const range = document.createRange();
      range.setStart(pre, 0);
      range.setEndBefore(node);
      const copy = node.cloneNode(false);
      return `${range.toString().length}:${node.textContent}:${copy.outerHTML}`;
    });
    const overlays = [...document.querySelectorAll('[data-link-overlay],[data-ascii-click-overlay]')].map(node =>
      [node.dataset.href || node.dataset.asciiClickTarget, node.style.left, node.style.top, node.style.width, node.style.height, node.style.zIndex].join());
    const box = pre.getBoundingClientRect();
    return JSON.stringify([pre.textContent, styled, overlays, box.width, box.height, getComputedStyle(pre).fontSize,
      Boolean(document.getElementById('white-transition-overlay')), window.__place()])
      // Builds from before December 2026 link to #/about and #guide instead of /about and /guide.
      .replace(/(["'])#\/?/g, '$1/');
  };
};

const run = async ({ script, steps }) => {
  const hash = text => {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
    return `${text.length}:${h}`;
  };
  const target = () => document.querySelector('pre') || document.body;
  const mouse = (type, x, y) => window.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x * innerWidth, clientY: y * innerHeight }));
  const touch = (type, y) => {
    const point = { identifier: 7, clientX: innerWidth / 2, clientY: y, target: target() };
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, { touches: { value: type === 'touchend' ? [] : [point] }, changedTouches: { value: [point] } });
    target().dispatchEvent(event);
  };
  const actions = {
    idle: () => {},
    move: i => mouse('mousemove', 0.5 + 0.4 * Math.cos(i / 9), 0.5 + 0.4 * Math.sin(i / 7)),
    click: i => { if (i === 0) mouse('mousemove', 0.3, 0.6); if (i === 1) mouse('mousedown', 0.3, 0.6); if (i === 40) mouse('mouseup', 0.3, 0.6); if (i === 45) mouse('click', 0.7, 0.4); },
    wheel: i => target().dispatchEvent(new WheelEvent('wheel', { deltaY: i % 40 < 30 ? 37 : -61, bubbles: true, cancelable: true })),
    fling: i => { if (i === 0) touch('touchstart', innerHeight * 0.8); else if (i < 7) touch('touchmove', innerHeight * 0.8 - i * 45); else if (i === 7) touch('touchend', innerHeight * 0.8 - 270); },
    slowfling: i => { if (i === 0) touch('touchstart', innerHeight * 0.6); else if (i < 9) touch('touchmove', innerHeight * 0.6 - i * 12); else if (i === 9) touch('touchend', innerHeight * 0.6 - 96); },
    link: i => {
      if (i !== 0) return;
      const links = [...document.querySelectorAll('[data-link-overlay]')].map(n => n.getBoundingClientRect()).filter(r => r.top > 0 && r.bottom < innerHeight);
      if (links[0]) document.querySelector('[data-link-overlay]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: links[0].left + links[0].width / 2, clientY: links[0].top + links[0].height * 0.4 }));
    }
  };
  window.__shots = [];
  const hashes = [];
  for (const [action, count] of script) {
    for (let i = 0; i < count; i++) {
      actions[action](i);
      const place = window.__place();
      await window.__step(steps[i % steps.length]);
      if (window.__place() !== place) await window.__load();
      const shot = window.__snapshot();
      window.__shots.push([action, i, shot]);
      hashes.push(hash(shot));
    }
  }
  return hashes;
};

const VIEWS = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true },
  laptop: { viewport: { width: 1280, height: 720 } },
  wide: { viewport: { width: 1920, height: 1200 } }
};
const full = [['idle', 75], ['move', 25], ['click', 60], ['wheel', 40], ['idle', 8], ['fling', 45], ['slowfling', 35], ['link', 58]];
const short = [['idle', 70], ['wheel', 25], ['fling', 40], ['link', 58]];
const CASES = [
  ['phone', '/', full, true], ['laptop', '/', full, true], ['wide', '/', short, false],
  ['laptop', '/about', short, false], ['phone', '/about', short, false],
  ['laptop', '/coffee', full, false], ['phone', '/coffee', short, false],
  ['laptop', '/security', short, false], ['laptop', '/presentations', short, false], ['laptop', '/fish', short, false]
];

const capture = async (browser, base, [view, route, script, ripple]) => {
  const context = await browser.newContext(VIEWS[view]);
  await context.addInitScript(install, ripple);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/#${route}`, { waitUntil: 'load' });
  await page.evaluate(() => window.__load());
  const hashes = await page.evaluate(run, { script, steps: [16.7, 16.6, 16.7, 33.4, 16.6] });
  assert.deepEqual(errors, []);
  return { page, context, hashes };
};

let failures = 0;
const compare = async (browser, engine, testCase) => {
  const name = `${engine} ${testCase[0]} ${testCase[1]}`;
  const [a, b] = await Promise.all([before, after].map(base => capture(browser, base, testCase)));
  const at = a.hashes.findIndex((hash, i) => hash !== b.hashes[i]);
  const distinct = new Set(a.hashes).size;
  if (at < 0) console.log(`same  ${name}: ${a.hashes.length} frames, ${distinct} distinct`);
  else {
    failures++;
    const [left, right] = await Promise.all([a, b].map(({ page }) => page.evaluate(i => window.__shots[i], at)));
    const [l, r] = [left, right].map(shot => shot[2].startsWith('[') ? JSON.parse(shot[2]) : [shot[2]]);
    const field = l.findIndex((value, i) => JSON.stringify(value) !== JSON.stringify(r[i]));
    const x = field === 0 ? [...l[0]].findIndex((c, i) => c !== r[0][i]) : -1;
    const total = a.hashes.filter((hash, i) => hash !== b.hashes[i]).length;
    console.log(`DIFF  ${name}: ${total}/${a.hashes.length} frames, first ${left[0]}#${left[1]} field ${field}`, field === 0
      ? { at: x, before: l[0].slice(x, x + 30), after: r[0].slice(x, x + 30), lengths: [l[0].length, r[0].length] }
      : { before: JSON.stringify(l[field]).slice(0, 400), after: JSON.stringify(r[field]).slice(0, 400) });
  }
  await Promise.all([a.context.close(), b.context.close()]);
};

for (const engine of engines) {
  const browser = await ({ chromium, firefox, webkit })[engine].launch();
  const queue = CASES.filter(([view, route]) => !only || new RegExp(only).test(`${view} ${route}`));
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await compare(browser, engine, next);
  }));
  await browser.close();
}
assert.equal(failures, 0, `${failures} scenarios differ`);
