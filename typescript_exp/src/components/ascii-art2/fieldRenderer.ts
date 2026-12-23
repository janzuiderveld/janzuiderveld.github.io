import type { MutableRefObject } from 'react';
import { CharacterGrid } from './characterGrid';
import { BORDER_FREQUENCY, characterSetLength, selectedCharacterSet } from './constants';
import type { CharacterPrecomputation } from './renderer';
import type { BlobCachePlane, BlobGridCache, ClickRipple, CursorState, TextPositionCacheResult } from './types';
import { createCosTable, createFastCos, createFastSin, createSinTable } from './utils';

/**
 * Draws a whole frame at once. `calculateCharacter` in renderer.ts defines what
 * each cell must be; this produces the same characters, and
 * fieldRenderer.test.ts compares the two. Work is split by how often it changes:
 * per grid size, per scrolled row, per cursor position, and per frame.
 */
export type FieldFrame = {
  time: number;
  now: number;
  aspect: number;
  scrolledRow: number;
  // During fast flings every stride-th column also fills the background columns
  // up to the next one. Cells marked exact are never copied from or over.
  repeat: { stride: number; exact: Uint8Array } | null;
};

export type FieldRenderer = (frame: FieldFrame, grid: CharacterGrid) => void;

type FieldSources = {
  text: TextPositionCacheResult;
  blobs: MutableRefObject<BlobGridCache>;
  cursor: MutableRefObject<CursorState>;
  suppressText: boolean;
};

const TAU = 2 * Math.PI;
const DEGREES = 360 / TAU;
const SPACE = 32;
const BORDER = 0x8000;
const MAX_DISTANCE = Math.sqrt(8) * 1.5;
const UINT32_MAX = 0xffffffff;
const LINK_UNDERLINES = '_‾-⎯⎺⎻⎼⎽';

const sinTable = createSinTable();
const cosTable = createCosTable();
const fastSin = createFastSin(sinTable);
const fastCos = createFastCos(cosTable);

// `combined` runs from 0 to 1 and the cell parity can add one more step.
const glyphs = Uint16Array.from(
  { length: characterSetLength + 2 },
  (_, index) => selectedCharacterSet.charCodeAt(index % characterSetLength)
);

export const createPrecomputation = (cols: number, rows: number, aspect: number): CharacterPrecomputation => {
  const safeCols = Math.max(cols, 1);
  const safeRows = Math.max(rows, 1);
  const sizeVal = Math.max(1, Math.min(safeCols, safeRows));
  const aspectWave = aspect * 0.2;

  const normX = new Float32Array(safeCols);
  const normY = new Float32Array(safeRows);
  const posX = new Float32Array(safeCols);
  const posY = new Float32Array(safeRows);
  const posXScaled = new Float32Array(safeCols);
  const posYScaled = new Float32Array(safeRows);
  const posXWave2 = new Float32Array(safeCols);
  const posXSquared = new Float32Array(safeCols);
  const posYSquared = new Float32Array(safeRows);

  const normXScale = 2 / safeCols;
  const normYScale = 2 / safeRows;
  const posXScale = (4 / sizeVal) * aspectWave;
  const posYScale = 5 / sizeVal;
  const posXOffset = cols / 6.25;
  const posYOffset = rows / 4;

  for (let x = 0; x < safeCols; x++) {
    const basePosX = (x - posXOffset) * posXScale;
    normX[x] = x * normXScale - 1;
    posX[x] = basePosX;
    posXScaled[x] = basePosX * 1.5;
    posXWave2[x] = basePosX * 0.8;
    posXSquared[x] = basePosX * basePosX;
  }

  for (let y = 0; y < safeRows; y++) {
    const basePosY = (y - posYOffset) * posYScale;
    normY[y] = y * normYScale - 1;
    posY[y] = basePosY;
    posYScaled[y] = basePosY * 1.5;
    posYSquared[y] = basePosY * basePosY;
  }

  return {
    cols, rows, aspect, normX, normY, posX, posY, sizeVal, aspectWave,
    posXScaled, posYScaled, posXWave2, posXSquared, posYSquared
  };
};

// The trig tables step in whole degrees. Repeating them over the full range of
// angles turns a lookup into an addition and a truncation, without a modulo.
const repeatTables = (maxDegrees: number) => {
  const turns = Math.ceil(maxDegrees / 360);
  const origin = 360 * (turns + 2);
  const sine = new Float64Array(origin * 2);
  const cosine = new Float64Array(origin * 2);
  for (let index = 0; index < sine.length; index++) {
    sine[index] = sinTable[index % 360];
    cosine[index] = cosTable[index % 360];
  }
  return { sine, cosine, origin, maxDegrees: turns * 360 };
};

const wrapDegrees = (degrees: number) => degrees - 360 * Math.floor(degrees / 360);

const createField = (cols: number, rows: number, aspect: number) => {
  const pre = createPrecomputation(cols, rows, aspect);
  const count = cols * rows;
  const spiral = new Float64Array(count);
  let maxDegrees = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const degrees = Math.sqrt(pre.posXSquared[x] + pre.posYSquared[y]) * 3 * DEGREES;
      spiral[y * cols + x] = degrees;
      maxDegrees = Math.max(maxDegrees, degrees, Math.abs(pre.posXWave2[x] * pre.posY[y] * DEGREES));
    }
  }

  return {
    pre,
    spiral,
    trig: repeatTables(maxDegrees),
    // Cells that animate: column index, plus BORDER on the edge of a blob.
    moving: new Uint16Array(count),
    movingStart: new Uint32Array(rows + 1),
    // Text cells that must vanish as soon as a whiteout starts.
    underlines: [] as number[],
    // Cursor distance as a wave angle (-1 on the cursor itself) and its falloff.
    reach: new Float64Array(count),
    falloff: new Float64Array(count),
    clicks: new Float64Array(count),
    waveX: new Float32Array(cols),
    waveY: new Float32Array(rows),
    borderX: new Float64Array(cols),
    borderY: new Float64Array(rows)
  };
};

type Field = ReturnType<typeof createField>;

const readRow = (plane: BlobCachePlane, y: number) => {
  const row = y - plane.startY;
  return plane.grid.length && row >= 0 && row < plane.height ? row * plane.width - plane.startX : null;
};

// Text and blob interiors only move when the page scrolls. Write them once and
// list the remaining cells so a frame visits nothing else.
const layOutCells = (
  field: Field,
  grid: CharacterGrid,
  text: TextPositionCacheResult,
  blobs: BlobGridCache,
  suppressText: boolean,
  scrolledRow: number
) => {
  const { cols, rows, codes } = grid;
  const { moving, movingStart } = field;
  const { grid: cells, gridCols, offsetY } = text;
  const { fixed, scroll } = blobs;
  const xLimit = Math.min(cols, fixed.width + fixed.startX);
  const scrollXLimit = Math.min(cols, scroll.width + scroll.startX);
  let count = 0;

  grid.special.clear();
  field.underlines = [];

  for (let y = 0; y < rows; y++) {
    const rowStart = y * cols;
    const fixedStart = (y - offsetY) * gridCols;
    const scrollStart = (y + scrolledRow - offsetY) * gridCols;
    const hasFixed = fixedStart >= 0 && fixedStart + cols <= cells.length;
    const hasScroll = scrollStart >= 0 && scrollStart + cols <= cells.length;
    const fixedBlob = readRow(fixed, y);
    const scrollBlob = readRow(scroll, y + scrolledRow);
    movingStart[y] = count;

    for (let x = 0; x < cols; x++) {
      const index = rowStart + x;
      const fixedCell = hasFixed ? cells[fixedStart + x] : null;
      const scrollCell = hasScroll ? cells[scrollStart + x] : null;
      const fixedText = fixedCell !== null && fixedCell.fixed ? fixedCell : null;
      const scrollText = scrollCell !== null && !scrollCell.fixed ? scrollCell : null;
      const visible = fixedText ?? scrollText;

      if (visible) {
        if ((fixedText && LINK_UNDERLINES.includes(fixedText.char)) || (scrollText && LINK_UNDERLINES.includes(scrollText.char))) {
          field.underlines.push(index);
        }
        if (!suppressText) {
          grid.set(index, visible.char);
          continue;
        }
      }

      let blob = 0;
      if (fixedBlob !== null && x < xLimit && (fixedText || !scrollText)) blob = fixed.grid[fixedBlob + x];
      if (blob === 0 && scrollBlob !== null && x < scrollXLimit && !fixedText) blob = scroll.grid[scrollBlob + x];

      if (blob === 1) {
        codes[index] = SPACE;
      } else {
        moving[count++] = blob === 2 ? x | BORDER : x;
      }
    }
  }
  movingStart[rows] = count;
};

const followCursor = (field: Field, position: { x: number; y: number }) => {
  const { pre, reach, falloff } = field;
  let maxDegrees = 0;
  for (let y = 0, index = 0; y < pre.rows; y++) {
    const distY = pre.normY[y] - position.y;
    for (let x = 0; x < pre.cols; x++, index++) {
      const distX = pre.normX[x] - position.x;
      const distance = Math.sqrt(distX * distX + distY * distY);
      const degrees = distance * 5 * DEGREES;
      reach[index] = distance < 0.05 ? -1 : degrees;
      falloff[index] = 1 / (distance + 1);
      if (degrees > maxDegrees) maxDegrees = degrees;
    }
  }
  if (maxDegrees > field.trig.maxDegrees) field.trig = repeatTables(maxDegrees);
};

const addClickRipple = (field: Field, ripple: ClickRipple, age: number) => {
  const { pre, clicks } = field;
  const { intensity } = ripple;
  const progress = age / ripple.lifespan;
  const size = progress * (2.0 + (intensity - 0.5) * 0.6);
  const width = 0.05 + 0.1 * progress + (intensity - 0.5) * 0.05;
  const widthSquared = width * width;
  const innerWidth = width * 0.6;
  const waveIntensity = 0.1 + (intensity - 0.5) * 0.15;
  const wavePhase = progress * 30 * ripple.speedFactor;
  const strength = intensity * (1 - progress);
  // Outside this ring the ripple contributes exactly nothing.
  const outer = (size + width) * (size + width);
  const inner = size > width ? (size - width) * (size - width) : 0;

  for (let y = 0, index = 0; y < pre.rows; y++) {
    const distY = pre.normY[y] - ripple.position.y;
    const distYSquared = distY * distY;
    for (let x = 0; x < pre.cols; x++, index++) {
      const distX = pre.normX[x] - ripple.position.x;
      const distanceSquared = distX * distX + distYSquared;
      if (distanceSquared > outer || distanceSquared < inner) continue;

      const distance = Math.sqrt(distanceSquared);
      const edge = Math.abs(distance - size);
      const ring = Math.max(0, 1 - (edge * edge) / widthSquared);
      const wave = fastSin(distance * 20 - wavePhase) * waveIntensity;
      let effect = strength * ring * (0.9 + wave);
      if (intensity > 0.8) {
        const innerEdge = Math.abs(distance - size * 0.4);
        effect += effect * 0.7 * Math.max(0, 1 - (innerEdge * innerEdge) / (innerWidth * innerWidth));
      }
      clicks[index] += effect;
    }
  }
};

// What the moving cells of one frame share.
type Waves = {
  inWindow: boolean;
  rippling: boolean;
  pulse: number;
  wavePhase: number;
  spiralPhase: number;
  mousePhase: number;
  ripplePhase: number;
};

const CURSOR_REACH = 0.3 * 5 * DEGREES;
const RIPPLE_REACH = 2 * 5 * DEGREES;

// A function of its own because Safari optimizes one that is called for every
// row, but keeps running the same loop slowly inside a call per frame.
const animateRow = (field: Field, codes: Uint16Array, waves: Waves, y: number) => {
  const { spiral, moving, movingStart, reach, falloff, clicks, waveX, waveY, borderX, borderY } = field;
  const { cols, posXWave2, posY } = field.pre;
  const { sine, cosine } = field.trig;
  const { inWindow, rippling, pulse, wavePhase, spiralPhase, mousePhase, ripplePhase } = waves;
  const rowStart = y * cols;
  const rowWave = waveY[y];
  const rowDegrees = posY[y] * DEGREES;
  const rowBorder = borderY[y];
  const end = movingStart[y + 1];

  for (let cell = movingStart[y]; cell < end; cell++) {
    const packed = moving[cell];
    const x = packed & 0x7fff;
    const index = rowStart + x;
    if (packed & BORDER && borderX[x] * rowBorder * 0.25 > -0.15) {
      codes[index] = SPACE;
      continue;
    }

    // Waves regularly cancel out to exactly one glyph boundary. Summing them
    // in the same order as calculateCharacter rounds those ties the same way.
    const base = waveX[x] * rowWave * 0.3
      + cosine[(posXWave2[x] * rowDegrees + wavePhase) | 0] * 0.2
      + sine[(spiral[index] + spiralPhase) | 0] * 0.2;
    const angle = inWindow ? reach[index] : 0;
    let combined: number;

    if (!inWindow) {
      combined = (base + 1) / 2;
    } else if (angle < 0) {
      combined = 0.95;
    } else {
      combined = (base + sine[(angle + mousePhase) | 0] * falloff[index] * 0.3 + 1) / 2;
      if (angle < CURSOR_REACH) combined += (1 - angle / CURSOR_REACH) * 0.8 * pulse;
      if (angle < RIPPLE_REACH) combined += sine[(angle + ripplePhase) | 0] * (1 - angle / RIPPLE_REACH) * 0.3;
      if (rippling) combined += Math.min(1, clicks[index]);
      if (combined > 1) combined = 1;
    }

    const glyph = combined * characterSetLength + ((x + y) & 1);
    codes[index] = glyph > -1 ? glyphs[glyph | 0] : 0;
  }
};

const animate = (field: Field, grid: CharacterGrid, cursor: CursorState, frame: FieldFrame) => {
  const { cols, rows, codes } = grid;
  const { pre, clicks, waveX, waveY, borderX, borderY } = field;
  const { origin } = field.trig;
  const { time } = frame;
  const timeFactor = time * 0.00003;
  const inWindow = cursor.isInWindow;

  for (let x = 0; x < cols; x++) {
    waveX[x] = fastSin(pre.posXScaled[x] + (timeFactor + cursor.normalized.x));
    borderX[x] = fastSin(x * BORDER_FREQUENCY + timeFactor * 80);
  }
  for (let y = 0; y < rows; y++) {
    waveY[y] = fastCos(pre.posYScaled[y] + (-timeFactor + cursor.normalized.y));
    borderY[y] = fastCos(y * BORDER_FREQUENCY - timeFactor * 40);
  }

  let rippling = false;
  if (inWindow) {
    for (const ripple of cursor.clickRipples) {
      const age = frame.now - ripple.timestamp;
      if (age >= ripple.lifespan) continue;
      if (!rippling) clicks.fill(0);
      rippling = true;
      addClickRipple(field, ripple, age);
    }
  }

  const waves: Waves = {
    inWindow,
    rippling,
    pulse: fastSin(time * 0.001) * 0.2 + 1,
    wavePhase: origin + wrapDegrees(timeFactor * 1.2 * DEGREES),
    spiralPhase: origin - wrapDegrees(timeFactor * 1.5 * DEGREES),
    mousePhase: origin - wrapDegrees(timeFactor * 2 * DEGREES),
    ripplePhase: origin - wrapDegrees(time * 0.0005 * 1.2 * DEGREES)
  };

  for (let y = 0; y < rows; y++) animateRow(field, codes, waves, y);
};

const noise = (hash: number) => {
  let h = (hash ^ (hash >>> 16)) >>> 0;
  h = Math.imul(h, 0x27d4eb2f) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h / UINT32_MAX;
};

type Erasure = {
  effect: { position: { x: number; y: number }; progress: number };
  edgeSalt: number;
  sparkSalt: number;
  sparkScale: number;
};

// The expanding or shrinking white circle, its dissolving edge and loose sparks.
const erase = (field: Field, grid: CharacterGrid, seed: number, { effect, edgeSalt, sparkSalt, sparkScale }: Erasure) => {
  const { codes, cols, rows } = grid;
  const { normX, normY } = field.pre;
  const { position, progress } = effect;
  const radius = progress * MAX_DISTANCE;
  const radiusSquared = radius * radius;
  const edgeWidth = 0.1 + progress * 0.2;
  const sparks = progress * sparkScale;
  const saltedSeed = (salt: number, y: number) => (
    ((seed ^ salt) + Math.imul(y - salt + 0x27d4eb2f, 0xc2b2ae35)) | 0
  );

  for (let y = 0, index = 0; y < rows; y++) {
    const distY = normY[y] - position.y;
    const edgeRow = saltedSeed(edgeSalt, y);
    const sparkRow = saltedSeed(sparkSalt, y);
    for (let x = 0; x < cols; x++, index++) {
      if (codes[index] === SPACE) continue;
      const distX = normX[x] - position.x;
      const distanceSquared = distX * distX + distY * distY;
      if (distanceSquared <= radiusSquared) {
        codes[index] = SPACE;
        continue;
      }
      const edgeDistance = Math.abs(Math.sqrt(distanceSquared) - radius);
      if (
        (edgeDistance < edgeWidth
          && noise((edgeRow + Math.imul(x + edgeSalt + 0x9e3779b9, 0x85ebca6b)) | 0) > edgeDistance / edgeWidth * 0.8)
        || noise((sparkRow + Math.imul(x + sparkSalt + 0x9e3779b9, 0x85ebca6b)) | 0) < sparks
      ) {
        codes[index] = SPACE;
      }
    }
  }
};

const repeatColumns = ({ codes, cols, rows }: CharacterGrid, { stride, exact }: NonNullable<FieldFrame['repeat']>) => {
  for (let y = 0; y < rows; y++) {
    const rowStart = y * cols;
    for (let x = 0; x < cols; x += stride) {
      const source = rowStart + x;
      if (exact[source]) continue;
      const end = Math.min(source + stride, rowStart + cols);
      for (let target = source + 1; target < end; target++) {
        if (!exact[target]) codes[target] = codes[source];
      }
    }
  }
};

// A window narrower than one character reports the cursor at infinity.
const withFiniteCursor = (state: CursorState): CursorState => (
  Number.isFinite(state.normalized.x + state.normalized.y)
    ? state
    : { ...state, normalized: { x: 0, y: 0 }, isInWindow: false }
);

export const createFieldRenderer = ({ text, blobs, cursor, suppressText }: FieldSources): FieldRenderer => {
  let field: Field | null = null;
  let laidOutGrid: CharacterGrid | null = null;
  let laidOutRow = 0;
  let laidOutBlobs: BlobGridCache | null = null;
  let cursorX = NaN;
  let cursorY = NaN;

  return (frame, grid) => {
    const state = withFiniteCursor(cursor.current);
    if (state.whiteOverlay?.active) {
      grid.codes.fill(SPACE);
      laidOutGrid = null;
      return;
    }

    const { cols, rows } = grid;
    if (!field || field.pre.cols !== cols || field.pre.rows !== rows || field.pre.aspect !== frame.aspect) {
      field = createField(cols, rows, frame.aspect);
      laidOutGrid = null;
      cursorX = NaN;
    }

    const whiteIn = state.whiteIn?.active ? state.whiteIn : null;
    const whiteout = state.whiteout?.active ? state.whiteout : null;
    const erasing = Boolean(whiteIn || whiteout);
    if (erasing || laidOutGrid !== grid || laidOutRow !== frame.scrolledRow || laidOutBlobs !== blobs.current) {
      layOutCells(field, grid, text, blobs.current, suppressText, frame.scrolledRow);
      laidOutGrid = grid;
      laidOutRow = frame.scrolledRow;
      laidOutBlobs = blobs.current;
    }

    const { x, y } = state.normalized;
    if (state.isInWindow && (x !== cursorX || y !== cursorY)) {
      followCursor(field, state.normalized);
      cursorX = x;
      cursorY = y;
    }

    animate(field, grid, state, frame);

    const seed = frame.time | 0;
    if (whiteIn) erase(field, grid, seed, { effect: whiteIn, edgeSalt: 17, sparkSalt: 23, sparkScale: 0.4 });
    if (whiteout) {
      erase(field, grid, seed, { effect: whiteout, edgeSalt: 31, sparkSalt: 41, sparkScale: 0.2 });
      for (const index of field.underlines) grid.codes[index] = SPACE;
    }
    if (frame.repeat) repeatColumns(grid, frame.repeat);
    // Both passes above write over settled cells, so the next frame starts afresh.
    if (erasing || frame.repeat) laidOutGrid = null;
  };
};
