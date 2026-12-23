// Films and extra photos must share the left and right edge of the object in the
// main picture, or of the text where the object is narrower. The object's edges are
// read from a screenshot of the finished page, not from the numbers in align.ts, so
// a new picture with old numbers fails. The text's edges come from its letters.
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';

const base = process.env.PREVIEW_URL || 'http://localhost:8000';
const output = process.env.CHECK_OUTPUT || 'tmp/browser-verification/media-alignment';
const engines = (process.env.CHECK_ENGINES || 'chrome,firefox,webkit').split(',');
const widths = (process.env.CHECK_WIDTHS || '390,820,1280,1920').split(',').map(Number);
const pages = ['/camera', '/biodiesellm', '/coffee', '/microwave', '/copy', '/fish', '/guide', '/vending', '/conversations-beyond-the-ordinary'];
const TOLERANCE = 3;
// Browsers draw a letter up to 0.03 px wider than the grid's cell, so the text's
// uneven right edge drifts by less than one letter across a wide screen.
const LETTER = 8;
const folders = { '/guide': 'audio-guide', '/conversations-beyond-the-ordinary': 'conversations' };
const plain = text => text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[\s\u00a0]+/g, ' ');
const texts = Object.fromEntries(await Promise.all(pages.map(async route => {
  const folder = new URL(`../src/assets/${folders[route] ?? route.slice(1)}/`, import.meta.url);
  const file = (await readdir(folder)).find(name => name.endsWith('_text.txt'));
  return [route, plain(await readFile(new URL(file, folder), 'utf8'))];
})));

// The columns of the ASCII page that hold lines of the project text.
const readText = (page, source) => page.evaluate(text => {
  const pre = document.querySelector('pre');
  const rows = pre.textContent.split('\n');
  const { left, width } = pre.getBoundingClientRect();
  const cell = width / rows[0].length;
  let first = Infinity;
  let last = 0;
  for (const row of rows) {
    for (const { 0: part, index } of row.matchAll(/\S+(?:[ \u00a0]\S+)+/g)) {
      if (part.length < 20 || !text.includes(part.replace(/\u00a0/g, ' '))) continue;
      first = Math.min(first, index);
      last = Math.max(last, index + part.length);
    }
  }
  return { left: left + first * cell, right: left + last * cell };
}, source);
// Tall enough to show the whole stack at once.
const HEIGHT = 3600;

await mkdir(output, { recursive: true });
const failures = [];

const check = async (engine, browser, width) => {
  const page = await browser.newPage({ viewport: { width, height: HEIGHT } });
  const reader = await browser.newPage();
  for (const route of pages) {
    await page.goto(`${base}${route}`);
    await page.waitForFunction(() => document.querySelector('pre')?.textContent.length > 200);
    await page.waitForTimeout(1800);
    const text = await readText(page, texts[route]);
    await page.goto('about:blank');
    await page.goto(`${base}${route}?photo=1`);
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('[data-photo-image] img')];
      return images.length > 0 && images.every(image => image.complete && image.naturalWidth)
        && document.querySelector('[data-photo-video], [data-photo-image] ~ [data-photo-image]');
    }, null, { timeout: 15000 });
    // The fade ends after a second; offscreen films are added after it.
    await page.waitForTimeout(2200);
    const frames = await page.evaluate(() => [...document.querySelectorAll('[data-photo-image], [data-photo-video]')].map(node => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      const film = node.querySelector('video');
      const photo = node.querySelector('img');
      const ratio = film ? film.videoHeight / film.videoWidth : photo ? photo.naturalHeight / photo.naturalWidth : 9 / 16;
      return { left, right, top, bottom, ratio, main: node === document.querySelector('[data-photo-image]') };
    }));
    const main = frames.find(frame => frame.main);
    const media = frames.filter(frame => !frame.main);
    const image = await page.screenshot({ path: `${output}/${engine}-${width}-${route.slice(1)}.png` });
    // Rows that only the main picture can fill. Its frame may reach behind the rest.
    const middle = frame => (frame.top + frame.bottom) / 2;
    const above = media.filter(frame => middle(frame) < middle(main));
    const below = media.filter(frame => middle(frame) > middle(main));
    const from = Math.max(main.top, 0, ...above.map(frame => frame.bottom + 1));
    const to = Math.min(main.bottom, HEIGHT, ...below.map(frame => frame.top - 1));
    const object = await reader.evaluate(async ({ source, from, to }) => {
      const picture = new Image();
      picture.src = source;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.width;
      canvas.height = picture.height;
      const context = canvas.getContext('2d');
      context.drawImage(picture, 0, 0);
      const { data, width } = context.getImageData(0, Math.ceil(from), picture.width, Math.floor(to - from));
      const dark = new Array(width).fill(0);
      for (let index = 0; index < data.length; index += 4) {
        if (Math.min(data[index], data[index + 1], data[index + 2]) < 225) dark[(index / 4) % width] += 1;
      }
      const filled = dark.map(count => count > 2);
      return { left: filled.indexOf(true), right: filled.lastIndexOf(true) + 1 };
    }, { source: `data:image/png;base64,${image.toString('base64')}`, from, to });
    const textIsWider = text.right - text.left > object.right - object.left;
    const column = textIsWider ? text : object;
    // A picture larger than a phone runs off the screen, possibly through a gap in the object.
    const lined = (edge, columnEdge, screenEdge, runsOff) => (
      Math.abs(edge - columnEdge) <= (textIsWider ? LETTER : TOLERANCE) || (!textIsWider && runsOff && Math.abs(edge - screenEdge) < 1)
    );
    const report = media.map(frame => {
      const shape = (frame.bottom - frame.top) / (frame.right - frame.left);
      const ok = lined(frame.left, column.left, 0, main.left < 0) && lined(frame.right, column.right, width, main.right > width)
        && Math.abs(shape / frame.ratio - 1) < 0.01 && frame.top >= 0;
      return { left: Math.round(frame.left - column.left), right: Math.round(frame.right - column.right), top: Math.round(frame.top), ok };
    });
    const ok = Number.isFinite(text.left) && media.length > 0 && report.every(item => item.ok);
    if (!ok) failures.push(`${engine} ${width} ${route}`);
    console.log(`${ok ? 'ok ' : 'OFF'} ${engine} ${width} ${route} ${textIsWider ? 'text' : 'object'} ${Math.round(column.left)}..${Math.round(column.right)}: ${report.map(item => `${item.left}/${item.right} px${item.ok ? '' : ` (top ${item.top})`}`).join(', ')}`);
  }
  await page.close();
  await reader.close();
};

await Promise.all(engines.map(async engine => {
  const browser = await (engine === 'chrome' ? chromium.launch({ channel: 'chrome' }) : { firefox, webkit }[engine].launch());
  await Promise.all(widths.map(width => check(engine, browser, width)));
  // Chrome can start its updater, which keeps close() waiting long after Chrome is gone.
  await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 5000))]);
}));
console.log(failures.length ? `Out of line: ${failures.join(', ')}` : 'All films and photos line up with the main picture or the text.');
process.exit(failures.length ? 1 : 0);
