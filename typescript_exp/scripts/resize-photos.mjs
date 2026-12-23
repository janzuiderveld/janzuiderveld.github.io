// Makes the published versions of the project photos from the originals beside
// them: a WebP, and a PNG (cutouts) or JPEG for Safari before version 14.
// Uses macOS sips and cwebp (brew install webp).
import { execFile } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const assets = new URL('../src/assets/', import.meta.url).pathname;

// Width in pixels: what a 2x laptop draws, or the original width where that is smaller.
const photos = [
  ['coffee/pictures/coffee_placeholder.png', 1224, 'png'],
  ['microwave/pictures/microwave_placeholder.png', 1512, 'png'],
  ['copy/pictures/copy_placeholder.png', 1536, 'png'],
  ['shedrick/pictures/shedrick_placeholder.png', 2064, 'png'],
  ['conversations/pictures/conversations_placeholder.png', 2236, 'png'],
  ['fish/pictures/fish_placeholder.png', 3612, 'png'],
  ['audio-guide/sign.png', 1536, 'png'],
  ['vending/pictures/vending-white-max.png', 1024, 'jpg'],
  ['vending/pictures/conflux_visitor_Gaiadrr.jpg', 2000, 'jpg'],
  ['vending/pictures/conflux_keypad_Gaiadrr.jpg', 2000, 'jpg'],
  ['security/pictures/security-bounded-space-white.png', 1536, 'jpg'],
  ['biodiesellm/pictures/biodiesellm_hover_white.png', 1536, 'jpg'],
  ['biodiesellm/pictures/biodiesellm_ars2026_overview.jpg', 1920, 'jpg'],
  ['biodiesellm/pictures/biodiesellm_ars2026_performance.jpg', 2400, 'jpg'],
  ['biodiesellm/pictures/biodiesellm_ars2026_detail.jpg', 2400, 'jpg'],
];

const size = async path => Math.round((await stat(path)).size / 1024);
const only = process.argv.slice(2);
const temp = await mkdtemp(join(tmpdir(), 'warana-photos-'));
try {
  for (const [path, width, fallback] of photos) {
    if (only.length && !only.some(name => path.includes(name))) continue;
    const original = join(assets, path);
    const { dir, name } = parse(original);
    const resized = join(temp, `${name}.png`);
    const target = join(dir, `${name}-web`);
    await run('sips', ['--resampleWidth', String(width), '-s', 'format', 'png', original, '--out', resized]);
    await run('cwebp', ['-quiet', '-q', '90', '-alpha_q', '100', '-sharp_yuv', '-m', '6', resized, '-o', `${target}.webp`]);
    await run('sips', ['-s', 'format', fallback === 'png' ? 'png' : 'jpeg',
      ...(fallback === 'png' ? [] : ['-s', 'formatOptions', '88']), resized, '--out', `${target}.${fallback}`]);
    console.log(`${name}: ${await size(original)} KB → ${await size(`${target}.webp`)} KB WebP, ${await size(`${target}.${fallback}`)} KB ${fallback.toUpperCase()}`);
  }
} finally {
  await rm(temp, { recursive: true });
}
