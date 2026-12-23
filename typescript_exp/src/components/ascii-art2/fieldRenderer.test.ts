import { describe, expect, it } from 'vitest';
import { CharacterGrid } from './characterGrid';
import { BLOB_RADIUS, CHAR_HEIGHT } from './constants';
import { createFieldRenderer, createPrecomputation } from './fieldRenderer';
import { buildPlane } from './hooks/useBlobCache';
import { calculateCharacter, clearCharacterCache } from './renderer';
import type { BlobGridCache, CursorState, TextPositionCacheResult } from './types';
import { createCosTable, createFastCos, createFastSin, createSinTable } from './utils';

const fastSin = createFastSin(createSinTable());
const fastCos = createFastCos(createCosTable());

const seededRandom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const LINES = ['WARANA', 'a line of text - with an underline ____', '', 'combined e\u0301 glyph', '|  spaced   art  |'];

const makeText = (cols: number, rows: number, random: () => number): TextPositionCacheResult => {
  const contentRows = rows * 3;
  const offsetY = -10;
  const gridCols = cols * 2;
  const text: TextPositionCacheResult = {
    cache: {}, bounds: {}, links: [], gridCols, offsetY,
    grid: new Array(gridCols * (contentRows + 20)).fill(null)
  };

  for (let block = 0; block < 7; block++) {
    const fixed = block < 2;
    const left = Math.floor(random() * cols) - 5;
    const top = Math.floor(random() * (fixed ? rows : contentRows - LINES.length));
    const key = `block-${block}`;
    text.cache[key] = [];
    text.bounds[key] = { minX: left, maxX: left + 40, minY: top, maxY: top + LINES.length - 1, fixed };
    LINES.forEach((line, lineIndex) => {
      Array.from(line.normalize('NFD').matchAll(/\P{M}\p{M}*/gu), match => match[0]).forEach((char, charIndex) => {
        const x = left + charIndex;
        const y = top + lineIndex;
        if (x >= 0 && x < gridCols) text.grid[(y - offsetY) * gridCols + x] = { char, fixed };
        if (char !== ' ') text.cache[key].push({ startX: x, endX: x, y, char, fixed });
      });
    });
  }
  return text;
};

const makeBlobs = (text: TextPositionCacheResult, cols: number, rows: number): BlobGridCache => {
  const plane = { bounds: text.bounds, cache: text.cache, cols };
  return {
    fixed: buildPlane({ ...plane, includeFixed: true, startY: -26, height: rows + 52 }),
    scroll: buildPlane({ ...plane, includeFixed: false, startY: -26, height: rows * 3 + 52 })
  };
};

const makeCursor = (random: () => number, now: number, effect: string): CursorState => {
  const point = () => ({ x: random() * 2 - 1, y: random() * 2 - 1 });
  return {
    grid: { x: 0, y: 0 },
    normalized: random() < 0.2 ? { x: 0, y: 0 } : point(),
    isInWindow: random() < 0.7,
    isActive: true,
    clickRipples: Array.from({ length: Math.floor(random() * 4) }, () => ({
      position: point(),
      timestamp: now - random() * 5000,
      intensity: random() * 1.4,
      lifespan: 1000 + random() * 3500,
      speedFactor: 0.5 + random()
    })),
    whiteout: effect === 'whiteout' ? { active: true, position: point(), progress: random() } : null,
    whiteIn: effect === 'whiteIn' ? { active: true, position: point(), progress: random() } : null,
    whiteOverlay: effect === 'overlay' ? { active: true } : null
  } as unknown as CursorState;
};

describe('createFieldRenderer', () => {
  it.each([
    { cols: 48, rows: 101, seed: 1 },
    { cols: 170, rows: 90, seed: 2 },
    { cols: 97, rows: 41, seed: 3 }
  ])('draws the same characters as calculateCharacter on a $cols x $rows grid', ({ cols, rows, seed }) => {
    const random = seededRandom(seed);
    const text = makeText(cols, rows, random);
    const blobs = { current: makeBlobs(text, cols, rows) };
    const cursor = { current: makeCursor(random, 0, 'none') };
    const aspect = 0.4 + random() * 1.6;
    const precomputed = createPrecomputation(cols, rows, aspect);
    const grid = new CharacterGrid(cols, rows);
    let seenUndefined = 0;

    for (const suppressText of [false, true]) {
      const draw = createFieldRenderer({ text, blobs, cursor, suppressText });
      // Reusing one renderer also covers what it keeps between frames.
      for (let frame = 0; frame < 60; frame++) {
        const time = frame < 2 ? frame * 16.7 : random() * 10 ** (3 + Math.floor(random() * 5));
        const now = 1.7e12 + Math.floor(random() * 1e6);
        const scrollY = frame % 3 ? cursor.current.grid.y : random() * rows * 2 * CHAR_HEIGHT;
        const effect = ['none', 'none', 'none', 'none', 'whiteIn', 'whiteout', 'overlay'][Math.floor(random() * 7)];
        if (frame % 4 !== 1) cursor.current = { ...makeCursor(random, now, effect), grid: { x: 0, y: scrollY } };

        draw({ time, now, aspect, scrolledRow: Math.floor(scrollY / CHAR_HEIGHT), repeat: null }, grid);

        clearCharacterCache();
        for (let y = 0; y < rows; y++) {
          let expected = '';
          for (let x = 0; x < cols; x++) {
            const char = calculateCharacter(
              x, y, cols, rows, aspect, time, text, blobs.current, cursor, scrollY,
              fastSin, fastCos, precomputed, time | 0, now, suppressText
            );
            if (char === undefined) seenUndefined += 1;
            expected += char;
          }
          expect(grid.text(y, 0, cols), `frame ${frame}, row ${y}, ${effect}`).toBe(expected);
        }
      }
    }
    expect(seenUndefined).toBeGreaterThan(0);
  }, 60_000);

  it('keeps drawing after a window too narrow for one character', () => {
    const random = seededRandom(4);
    const text = makeText(30, 8, random);
    const cursor = { current: { ...makeCursor(random, 0, 'none'), isInWindow: true } };
    const draw = createFieldRenderer({ text, blobs: { current: makeBlobs(text, 30, 8) }, cursor, suppressText: false });
    const frame = { time: 100, now: 0, aspect: 1, scrolledRow: 0, repeat: null };

    cursor.current.normalized = { x: Infinity, y: 0 };
    draw(frame, new CharacterGrid(0, 8));
    const grid = new CharacterGrid(30, 8);
    draw(frame, grid);

    expect(new Set(grid.codes).size).toBeGreaterThan(5);
    expect(Array.from({ length: 8 }, (_, y) => grid.text(y, 0, 30)).join('')).not.toContain('undefined');
  });

  it('repeats background columns during a fling but never across exact cells', () => {
    const random = seededRandom(9);
    const [cols, rows] = [20, 6];
    const text = { ...makeText(cols, rows, random), cache: {}, grid: [], gridCols: 0 };
    const blobs = { current: makeBlobs(text, cols, rows) };
    const cursor = { current: makeCursor(random, 0, 'none') };
    const frame = { time: 5000, now: 0, aspect: 1, scrolledRow: 0 };
    const exact = new Uint8Array(cols * rows);
    exact[4] = 1; // a repeated cell
    exact[9] = 1; // a source cell

    const full = new CharacterGrid(cols, rows);
    const repeated = new CharacterGrid(cols, rows);
    createFieldRenderer({ text, blobs, cursor, suppressText: false })({ ...frame, repeat: null }, full);
    createFieldRenderer({ text, blobs, cursor, suppressText: false })({ ...frame, repeat: { stride: 3, exact } }, repeated);

    const sources = Array.from({ length: cols }, (_, x) => (x === 4 || (x >= 9 && x < 12) ? x : x - (x % 3)));
    expect(Array.from(repeated.codes.subarray(0, cols))).toEqual(sources.map(x => full.codes[x]));
  });
});

describe('buildPlane', () => {
  it('marks the same cells as measuring the distance to every character', () => {
    const random = seededRandom(5);
    const [cols, rows] = [70, 30];
    const text = makeText(cols, rows, random);

    for (const includeFixed of [true, false]) {
      const plane = buildPlane({ bounds: text.bounds, cache: text.cache, cols, includeFixed, startY: -7, height: rows * 2 });
      const positions = Object.keys(text.cache)
        .filter(key => text.bounds[key].fixed === includeFixed)
        .flatMap(key => text.cache[key]);
      const expected = Array.from(plane.grid, (_, index) => {
        const x = plane.startX + (index % plane.width);
        const y = plane.startY + Math.floor(index / plane.width);
        const nearest = Math.min(...positions.map(({ startX, y: textY }) => (x - startX) ** 2 + (y - textY) ** 2 * 1.5));
        if (nearest < (BLOB_RADIUS - 1.5) ** 2) return 1;
        return nearest < BLOB_RADIUS ** 2 ? 2 : 0;
      });
      expect(Array.from(plane.grid)).toEqual(expected);
      expect(new Set(expected).size).toBe(3);
    }
  });
});
