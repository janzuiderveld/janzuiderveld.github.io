// Makes the published versions of the large project videos from the originals
// beside them. H.264 plays in every browser; the sound is copied unchanged.
// `faststart` puts the index first, so playback need not wait for the file's end.
// Needs ffmpeg (brew install ffmpeg).
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const assets = new URL('../src/assets/', import.meta.url).pathname;

// Sizes cover what a 2x laptop draws. A higher crf means a smaller, softer file.
const videos = [
  { from: 'coffee/pictures/Het Nieuwe Instituut (1).mov', to: 'coffee/pictures/het-nieuwe-instituut-web.mp4', crf: 23 },
  { from: 'microwave/pictures/microwave_sample.mp4', to: 'microwave/pictures/microwave_sample-web.mp4', crf: 23, size: '864:1080' },
  { from: 'conversations/pictures/iii_mini_docu_1080p_AdobeExpress_h264.mp4', to: 'conversations/pictures/iii_mini_docu-web.mp4', crf: 26, size: '1600:900' },
];

const size = async path => `${((await stat(path)).size / 1e6).toFixed(1)} MB`;
const only = process.argv.slice(2);
await Promise.all(videos.filter(({ from }) => !only.length || only.some(name => from.includes(name))).map(async video => {
  const original = join(assets, video.from);
  const target = join(assets, video.to);
  await run('ffmpeg', ['-v', 'error', '-y', '-threads', '4', '-i', original,
    '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1',
    ...(video.size ? ['-vf', `scale=${video.size}:flags=lanczos`] : []),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(video.crf), '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p',
    '-c:a', 'copy', '-movflags', '+faststart', target]);
  console.log(`${video.to}: ${await size(original)} → ${await size(target)}`);
}));
