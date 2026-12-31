import { useEffect, useRef } from 'react';
import {
  FRAME_DURATION,
  CHAR_HEIGHT,
  IS_SAFARI
} from '../constants';
import { CharacterGrid } from '../characterGrid';
import type { FieldRenderer } from '../fieldRenderer';
import { LinkPosition, Size, TextPositionCacheResult } from '../types';
import { getGridDimensions } from '../utils';
import { getRowsToFill, measureRowHeight } from '../../../utils/viewport';

const HTML_ESCAPE_PATTERN = /[&<>]/g;
const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;'
};

const escapeHtmlText = (value: string) => (
  value.replace(HTML_ESCAPE_PATTERN, char => HTML_ESCAPE_MAP[char])
);

const escapeHtmlCharacter = (value: string) => {
  if (value === '&') return '&amp;';
  if (value === '<') return '&lt;';
  if (value === '>') return '&gt;';
  return value;
};

const stringifyFrameCell = (value: unknown) => String(value);

const stringifyFrameCells = (row: unknown[], start: number = 0, end: number = row.length) => {
  let value = '';
  for (let index = start; index < end; index++) {
    value += stringifyFrameCell(row[index]);
  }
  return value;
};

// A run of background characters, or one linked, bold or italic character.
type FrameDomSegment = {
  node: Node; // child of the <pre>
  text: Text; // holds the characters: `node` itself or its only child
  styled: boolean;
  start: number;
  end: number;
  value: string;
};

type StyledCell = { col: number; template: string };

type FrameDomRow = {
  styles: StyledCell[];
  segments: FrameDomSegment[];
};

type FrameDom = {
  rows: number;
  cols: number;
  scrolledRow: number;
  styleMap: Map<number, string>;
  domRows: FrameDomRow[];
};

const frameDomByElement = new WeakMap<HTMLPreElement, FrameDom>();
const frameWriterTokenByElement = new WeakMap<HTMLPreElement, number>();
let nextFrameWriterToken = 0;

const getVisibleTextCell = (
  textPositionCache: TextPositionCacheResult,
  x: number,
  y: number,
  scrolledY: number
) => {
  const { grid, gridCols, offsetY } = textPositionCache;
  const fixedY = y - offsetY;
  const fixedIndex = fixedY * gridCols + x;
  const fixedCell = x >= 0 &&
    x < gridCols &&
    fixedY >= 0 &&
    fixedIndex >= 0 &&
    fixedIndex < grid.length
      ? grid[fixedIndex]
      : null;

  if (fixedCell?.fixed) {
    return fixedCell;
  }

  const scrolledGridY = y + scrolledY - offsetY;
  const scrolledIndex = scrolledGridY * gridCols + x;
  const scrolledCell = x >= 0 &&
    x < gridCols &&
    scrolledGridY >= 0 &&
    scrolledIndex >= 0 &&
    scrolledIndex < grid.length
      ? grid[scrolledIndex]
      : null;

  return scrolledCell && !scrolledCell.fixed ? scrolledCell : null;
};

export const shouldCalculateExactFrameCell = (
  textPositionCache: TextPositionCacheResult,
  styleMap: Map<number, string>,
  cols: number,
  x: number,
  y: number,
  scrolledY: number,
  sourceRequiresExact: boolean = false
) => (
  sourceRequiresExact ||
  styleMap.has(y * cols + x) ||
  Boolean(getVisibleTextCell(textPositionCache, x, y, scrolledY))
);

export const renderRowsToHtml = (
  rowBuffers: string[][],
  rows: number,
  cols: number,
  styleMap: Map<number, string>
) => {
  const hasStyles = styleMap.size > 0;
  const lines = new Array(rows);

  if (!hasStyles) {
    for (let y = 0; y < rows; y++) {
      lines[y] = escapeHtmlText(stringifyFrameCells(rowBuffers[y]));
    }
  } else {
    for (let y = 0; y < rows; y++) {
      const row = rowBuffers[y];
      let line = '';
      for (let x = 0; x < cols; x++) {
        const mapKey = y * cols + x;
        const styled = styleMap.get(mapKey);
        const char = escapeHtmlCharacter(stringifyFrameCell(row[x]));
        line += styled ? styled.replace('$', char) : char;
      }
      lines[y] = line;
    }
  }

  return lines.join('\n');
};

const NO_STYLES: StyledCell[] = [];

const groupStylesByRow = (styleMap: Map<number, string>, rows: number, cols: number) => {
  const byRow: StyledCell[][] = new Array(rows).fill(NO_STYLES);
  styleMap.forEach((template, key) => {
    const row = Math.floor(key / cols);
    if (row < 0 || row >= rows) {
      return;
    }
    if (byRow[row] === NO_STYLES) {
      byRow[row] = [];
    }
    byRow[row].push({ col: key % cols, template });
  });
  byRow.forEach(styles => styles.sort((left, right) => left.col - right.col));
  return byRow;
};

const hasSameStyles = (left: StyledCell[], right: StyledCell[]) => (
  left.length === right.length &&
  left.every(({ col, template }, index) => col === right[index].col && template === right[index].template)
);

const styledNodes = new Map<string, Node | null>();

const createStyledNode = (template: string, text: Text): Node => {
  let node = styledNodes.get(template);
  if (node === undefined) {
    const wrapper = document.createElement('template');
    wrapper.innerHTML = template.replace('$', '');
    node = wrapper.content.firstChild;
    styledNodes.set(template, node);
  }

  if (!node) {
    return text;
  }

  const styled = document.importNode(node, true);
  styled.appendChild(text);
  return styled;
};

// Every row but the last ends with a line break in its final run of characters.
const readSegment = (
  grid: CharacterGrid,
  row: number,
  { styled, start, end }: Pick<FrameDomSegment, 'styled' | 'start' | 'end'>
) => (
  grid.text(row, start, end) + (!styled && end === grid.cols && row < grid.rows - 1 ? '\n' : '')
);

const createDomRow = (grid: CharacterGrid, row: number, styles: StyledCell[]): FrameDomRow => {
  const segments: FrameDomSegment[] = [];
  const addSegment = (start: number, end: number, template?: string) => {
    const styled = template !== undefined;
    const value = readSegment(grid, row, { styled, start, end });
    const text = document.createTextNode(value);
    segments.push({ node: styled ? createStyledNode(template, text) : text, text, styled, start, end, value });
  };

  let cursor = 0;
  for (const { col, template } of styles) {
    if (col > cursor) {
      addSegment(cursor, col);
    }
    addSegment(col, col + 1, template);
    cursor = col + 1;
  }
  addSegment(cursor, grid.cols);

  return { styles, segments };
};

const appendDomRow = (parent: Node, domRow: FrameDomRow) => {
  for (const segment of domRow.segments) {
    parent.appendChild(segment.node);
  }
};

const attachFrameDom = (element: HTMLPreElement, frameDom: FrameDom) => {
  const fragment = document.createDocumentFragment();
  frameDom.domRows.forEach(domRow => appendDomRow(fragment, domRow));
  element.replaceChildren(fragment);
};

// Only touches nodes whose characters changed. Returns false when something
// outside this module took a node out of the <pre>.
const updateDomRow = (element: HTMLPreElement, grid: CharacterGrid, domRow: FrameDomRow, row: number) => {
  let attached = true;
  for (const segment of domRow.segments) {
    const value = readSegment(grid, row, segment);
    if (value !== segment.value) {
      segment.value = value;
      segment.text.data = value;
      attached = attached && segment.node.parentNode === element;
    }
  }
  return attached;
};

// Scrolled text keeps its nodes: the rows that left on one side of the screen
// move to the other side, and everything in between stays in place.
const scrollFrameDom = (element: HTMLPreElement, frameDom: FrameDom, scrolledRow: number) => {
  const shift = scrolledRow - frameDom.scrolledRow;
  frameDom.scrolledRow = scrolledRow;
  if (Math.abs(shift) >= frameDom.rows) {
    return;
  }

  const fragment = document.createDocumentFragment();
  const split = shift > 0 ? shift : frameDom.rows + shift;
  const top = frameDom.domRows.slice(0, split);
  const bottom = frameDom.domRows.slice(split);
  (shift > 0 ? top : bottom).forEach(domRow => appendDomRow(fragment, domRow));
  element.insertBefore(fragment, shift > 0 ? null : element.firstChild);
  frameDom.domRows = [...bottom, ...top];
};

// Replaces the rows whose links or bold cells moved and leaves the others alone.
const restyleFrameDom = (element: HTMLPreElement, grid: CharacterGrid, frameDom: FrameDom, styleMap: Map<number, string>) => {
  const stylesByRow = groupStylesByRow(styleMap, grid.rows, grid.cols);
  frameDom.styleMap = styleMap;
  frameDom.domRows = frameDom.domRows.map((current, row) => {
    if (hasSameStyles(current.styles, stylesByRow[row])) {
      return current;
    }

    const next = createDomRow(grid, row, stylesByRow[row]);
    const first = current.segments[0].node;
    if (first.parentNode === element) {
      const fragment = document.createDocumentFragment();
      appendDomRow(fragment, next);
      element.insertBefore(fragment, first);
      current.segments.forEach(({ node }) => node.parentNode?.removeChild(node));
    }
    return next;
  });
};

// Low zoom levels can report an empty style map for a moment. The styled nodes
// stay as long as the text they wrap is still in the same cells.
const keepsStyledCells = (grid: CharacterGrid, frameDom: FrameDom) => (
  frameDom.domRows.every(({ segments }, row) => (
    segments.every(segment => !segment.styled || readSegment(grid, row, segment) === segment.value)
  ))
);

export const renderFrameToPreElement = (
  element: HTMLPreElement,
  grid: CharacterGrid,
  styleMap: Map<number, string>,
  scrolledRow: number = 0
) => {
  const { rows, cols } = grid;
  const current = frameDomByElement.get(element);

  if (!current || current.rows !== rows || current.cols !== cols) {
    const domRows = groupStylesByRow(styleMap, rows, cols).map((styles, row) => createDomRow(grid, row, styles));
    const frameDom: FrameDom = { rows, cols, scrolledRow, styleMap, domRows };
    attachFrameDom(element, frameDom);
    frameDomByElement.set(element, frameDom);
    return;
  }

  if (current.styleMap !== styleMap && !(styleMap.size === 0 && keepsStyledCells(grid, current))) {
    if (current.styleMap.size && styleMap.size) {
      scrollFrameDom(element, current, scrolledRow);
    }
    restyleFrameDom(element, grid, current, styleMap);
  }
  current.scrolledRow = scrolledRow;

  let attached = element.firstChild === (current.domRows[0]?.segments[0].node ?? null);
  current.domRows.forEach((domRow, row) => {
    attached = updateDomRow(element, grid, domRow, row) && attached;
  });
  if (!attached) {
    attachFrameDom(element, current);
  }
};

const BOLD_ITALIC = '<span style="font-weight:bold; font-style:italic; text-shadow: 0px 0px 1px #000;">$</span>';
const BOLD = '<span style="font-weight:bold; text-shadow: 0px 0px 1px #000;">$</span>';
const ITALIC = '<span style="font-style:italic;">$</span>';
const NATIVE_LINK = '<span class="ascii-link native-link-letter" aria-hidden="true">$</span>';
type NativeLinks = boolean | Record<string, string>;
const linkTemplate = (url: string) => (
  `<a href="${url}" style="color:rgb(63, 52, 219); text-decoration: underline; cursor: pointer;" data-link-url="${url}" class="ascii-link" target="_blank" onclick="window.open('${url}', '_blank')">$</a>`
);

type TextLayer = {
  scrolledRow: number;
  styleMap: Map<number, string>;
  characters: Array<{ index: number; char: string }>;
  exact: Uint8Array | null;
};

// The index range of the positions that fall on rows `first` to `last`.
const findRows = (positions: Array<{ y: number }>, first: number, last: number): [number, number] => {
  // Positions are pushed in y-order during text positioning; fall back if unsorted
  if (positions[0].y > positions[positions.length - 1].y) {
    return [0, positions.length];
  }

  const findFirst = (isPast: (y: number) => boolean, from: number) => {
    let low = from;
    let high = positions.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (isPast(positions[mid].y)) {
        high = mid;
      } else {
        low = mid + 1;
      }
    }
    return low;
  };

  const start = findFirst(y => y >= first, 0);
  return [start, findFirst(y => y > last, start)];
};

// Everything about the text that depends only on the scrolled row.
const buildTextLayer = (
  text: TextPositionCacheResult,
  { rows, cols }: CharacterGrid,
  scrolledRow: number,
  nativeLinkTargets: NativeLinks
): TextLayer => {
  const styleMap = new Map<number, string>();
  const characters: TextLayer['characters'] = [];

  for (const link of text.links) {
    const y = text.bounds[link.textKey]?.fixed ? link.y : link.y - scrolledRow;
    if (y < 0 || y >= rows) {
      continue;
    }
    const native = nativeLinkTargets === true || (nativeLinkTargets && nativeLinkTargets[link.url]);
    const template = native ? NATIVE_LINK : linkTemplate(link.url);
    for (let x = Math.max(0, link.startX); x <= link.endX && x < cols; x++) {
      styleMap.set(y * cols + x, template);
    }
  }

  for (const textKey in text.cache) {
    const positions = text.cache[textKey];
    if (!positions.length) {
      continue;
    }

    const rowOffset = text.bounds[textKey]?.fixed ? 0 : scrolledRow;
    const [start, end] = findRows(positions, rowOffset, rowOffset + rows - 1);
    for (let i = start; i < end; i++) {
      const { startX: x, y: textRow, char } = positions[i];
      const y = textRow - rowOffset;
      if (y < 0 || y >= rows || x < 0 || x >= cols || !char || char === ' ') {
        continue;
      }

      const index = y * cols + x;
      characters.push({ index, char });
      if (styleMap.has(index)) {
        continue;
      }

      const cell = x < text.gridCols && textRow >= text.offsetY
        ? text.grid[(textRow - text.offsetY) * text.gridCols + x]
        : null;
      if (cell?.isBold) {
        styleMap.set(index, cell.isItalic ? BOLD_ITALIC : BOLD);
      } else if (cell?.isItalic) {
        styleMap.set(index, ITALIC);
      }
    }
  }

  return { scrolledRow, styleMap, characters, exact: null };
};

const getExactCells = (layer: TextLayer, text: TextPositionCacheResult, { rows, cols }: CharacterGrid) => {
  if (!layer.exact) {
    layer.exact = new Uint8Array(rows * cols);
    for (let index = 0; index < layer.exact.length; index++) {
      const x = index % cols;
      const y = (index - x) / cols;
      layer.exact[index] = shouldCalculateExactFrameCell(text, layer.styleMap, cols, x, y, layer.scrolledRow) ? 1 : 0;
    }
  }
  return layer.exact;
};

// Fast flings draw only every second or third background column.
const getColumnStride = (isScrolling: boolean, velocity: number) => {
  if (!isScrolling || velocity <= 5) return 1;
  if (velocity > 40) return 3;
  if (velocity > 20 || IS_SAFARI) return 2;
  return 1;
};

export const useAnimation = (
  textRef: React.RefObject<HTMLPreElement>,
  size: Size,
  drawField: FieldRenderer,
  scrollOffsetRef: React.MutableRefObject<number>,
  textPositionCache: TextPositionCacheResult,
  isScrolling: React.MutableRefObject<boolean>,
  scrollVelocity: React.MutableRefObject<number>,
  linkPositionsRef: React.MutableRefObject<LinkPosition[]>,
  isPaused: boolean = false,
  setLinkClicked?: React.Dispatch<React.SetStateAction<string | null>>,
  shouldOverlayTextCharacters: () => boolean = () => true,
  nativeLinkTargets: NativeLinks = false
) => {
  const nextFrameTimeRef = useRef<number>(0);

  useEffect(() => {
    const element = textRef.current;
    if (!element || !size.width || !size.height || isPaused) {
      return;
    }

    const style = document.createElement('style');
    style.textContent = `
        .ascii-link:hover {
            background-color: rgba(52, 152, 219, 0.2) !important;
            color: #ffffff !important;
            text-decoration: underline !important;
        }
        
        .ascii-link, a {
            pointer-events: auto !important;
            cursor: pointer !important;
        }
        
        pre a {
            pointer-events: auto !important;
            z-index: 1000 !important;
            position: relative !important;
        }
    `;
    document.head.appendChild(style);
    nextFrameWriterToken += 1;
    const writerToken = nextFrameWriterToken;
    frameWriterTokenByElement.set(element, writerToken);

    const isCurrentWriter = () => (
      animationActive && frameWriterTokenByElement.get(element) === writerToken
    );

    const handleLinkClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const linkElement = target.closest('a');
      if (linkElement && linkElement.getAttribute('href')) {
        const url = linkElement.getAttribute('href') || '';
        if (setLinkClicked) {
          setLinkClicked(url);
        }
      }
    };

    element.addEventListener('click', handleLinkClick);

    const { cols, rows: baseRows } = getGridDimensions(size.width, size.height);
    let rows = baseRows;

    if (IS_SAFARI) {
      const charHeightPx = CHAR_HEIGHT;
      const extraRows = Math.max(1, Math.ceil((size.height * 0.035) / charHeightPx));
      rows += extraRows;
    }
    rows = getRowsToFill(rows, size.height, measureRowHeight(element));

    const aspectRatio = size.width / size.height;

    const grid = new CharacterGrid(cols, rows);
    let textLayer: TextLayer | null = null;

    let animationFrameId = 0;
    let animationActive = true;
    const scheduleNextFrame = () => {
      if (!isCurrentWriter()) {
        return;
      }

      animationFrameId = requestAnimationFrame(animate);
    };

    const animate = (timestamp: number) => {
      if (!isCurrentWriter()) {
        return;
      }

      // Keep the deadline's fractional remainder. Comparing every rounded rAF
      // timestamp to 16.666 ms used to discard normal 60 Hz frames. The small
      // tolerance handles clock precision without rendering at 120/144 Hz.
      const frameDue = timestamp >= nextFrameTimeRef.current - 0.5;

      if (frameDue) {
        // Skip heavy work when the tab is hidden, but keep timestamps fresh
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          nextFrameTimeRef.current = 0;
          scheduleNextFrame();
          return;
        }

        nextFrameTimeRef.current = timestamp - nextFrameTimeRef.current > FRAME_DURATION
          ? timestamp + FRAME_DURATION
          : nextFrameTimeRef.current + FRAME_DURATION;

        // One snapshot places the text, its styles and the field in this frame.
        const scrolledRow = Math.floor(scrollOffsetRef.current / CHAR_HEIGHT);
        if (textLayer?.scrolledRow !== scrolledRow) {
          textLayer = buildTextLayer(textPositionCache, grid, scrolledRow, nativeLinkTargets);
        }

        const stride = getColumnStride(isScrolling.current, Math.abs(scrollVelocity.current));
        drawField({
          time: timestamp,
          now: Date.now(),
          aspect: aspectRatio,
          scrolledRow,
          repeat: stride > 1 ? { stride, exact: getExactCells(textLayer, textPositionCache, grid) } : null
        }, grid);

        if (shouldOverlayTextCharacters()) {
          for (const { index, char } of textLayer.characters) {
            grid.set(index, char);
          }
        }

        renderFrameToPreElement(element, grid, textLayer.styleMap, scrolledRow);
      }

      scheduleNextFrame();
    };

    scheduleNextFrame();

    return () => {
      animationActive = false;
      cancelAnimationFrame(animationFrameId);
      if (frameWriterTokenByElement.get(element) === writerToken) {
        frameWriterTokenByElement.delete(element);
      }
      nextFrameTimeRef.current = 0;
      element.removeEventListener('click', handleLinkClick);
      document.head.removeChild(style);
    };
  }, [
    textRef,
    size.width,
    size.height,
    drawField,
    scrollOffsetRef,
    isScrolling,
    scrollVelocity,
    linkPositionsRef,
    isPaused,
    setLinkClicked,
    shouldOverlayTextCharacters,
    nativeLinkTargets,
    textPositionCache.bounds,
    textPositionCache.links
  ]);

  return undefined;
};
