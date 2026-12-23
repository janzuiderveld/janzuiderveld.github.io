import { useCallback, useRef } from 'react';
import {
  BLOB_PADDING_MULTIPLIER,
  BLOB_RADIUS,
  IS_SAFARI,
  SAFARI_BLOB_PADDING_MULTIPLIER
} from '../constants';
import {
  BlobCachePlane,
  BlobGridCache,
  Size,
  TextPositionCacheResult
} from '../types';
import { getGridDimensions } from '../utils';

const createEmptyPlane = (): BlobCachePlane => ({
  grid: new Uint8Array(0),
  startX: 0,
  startY: 0,
  width: 0,
  height: 0
});

const createEmptyBlobCache = (): BlobGridCache => ({
  fixed: createEmptyPlane(),
  scroll: createEmptyPlane()
});

type PlaneBuildConfig = {
  bounds: TextPositionCacheResult['bounds'];
  cache: TextPositionCacheResult['cache'];
  cols: number;
  includeFixed: boolean;
  startY: number;
  height: number;
};

// Half the width of a blob at each row above or below its character.
const blobProfile = (radius: number) => {
  const rows: Array<{ dy: number; reach: number }> = [];
  for (let dy = -BLOB_RADIUS; dy <= BLOB_RADIUS; dy += 1) {
    let reach = -1;
    while ((reach + 1) * (reach + 1) + dy * dy * 1.5 < radius * radius) reach += 1;
    if (reach >= 0) rows.push({ dy, reach });
  }
  return rows;
};

const LAYERS = [
  { value: 2, profile: blobProfile(BLOB_RADIUS) },
  // Drawn last: the interior of any blob covers the border of its neighbours.
  { value: 1, profile: blobProfile(BLOB_RADIUS - 1.5) }
];

export const buildPlane = ({
  bounds,
  cache,
  cols,
  includeFixed,
  startY,
  height
}: PlaneBuildConfig): BlobCachePlane => {
  if (height <= 0) {
    return createEmptyPlane();
  }

  const paddingMultiplier = IS_SAFARI ? SAFARI_BLOB_PADDING_MULTIPLIER : BLOB_PADDING_MULTIPLIER;
  const padding = Math.max(1, Math.round(BLOB_RADIUS * paddingMultiplier));
  const startX = -padding;
  const width = cols + padding * 2;
  const grid = new Uint8Array(width * height);

  for (const { value, profile } of LAYERS) {
    // Blobs of characters this close together overlap on every row, so a run of
    // text can be filled as one span per row.
    const maxGap = Math.min(...profile.map(({ reach }) => reach)) * 2 + 1;

    for (const textKey in cache) {
      if (bounds[textKey]?.fixed !== includeFixed) {
        continue;
      }

      const positions = cache[textKey];
      for (let index = 0; index < positions.length; index += 1) {
        const { startX: firstX, y } = positions[index];
        let lastX = firstX;
        while (
          index + 1 < positions.length
          && positions[index + 1].y === y
          && positions[index + 1].startX >= lastX
          && positions[index + 1].startX - lastX <= maxGap
        ) {
          index += 1;
          lastX = positions[index].startX;
        }

        for (const { dy, reach } of profile) {
          const row = y + dy - startY;
          const from = Math.max(0, firstX - reach - startX);
          const to = Math.min(width, lastX + reach + 1 - startX);
          if (row >= 0 && row < height && from < to) {
            grid.fill(value, row * width + from, row * width + to);
          }
        }
      }
    }
  }

  return { grid, startX, startY, width, height };
};

export const useBlobCache = (
  textPositionCache: TextPositionCacheResult,
  size: Size
) => {
  const blobGridCache = useRef<BlobGridCache>(createEmptyBlobCache());
  const needsRebuildRef = useRef(true);
  const rebuildCacheTimeoutRef = useRef<number | null>(null);
  const builtForRef = useRef<{ text: TextPositionCacheResult['cache']; cols: number; rows: number } | null>(null);

  const buildBlobCache = useCallback(() => {
    if (!size.width || !size.height) {
      blobGridCache.current = createEmptyBlobCache();
      builtForRef.current = null;
      needsRebuildRef.current = false;
      return;
    }

    const { cols, rows } = getGridDimensions(size.width, size.height);
    const builtFor = builtForRef.current;
    if (builtFor && builtFor.text === textPositionCache.cache && builtFor.cols === cols && builtFor.rows === rows) {
      needsRebuildRef.current = false;
      return;
    }
    builtForRef.current = { text: textPositionCache.cache, cols, rows };

    const paddingMultiplier = IS_SAFARI ? SAFARI_BLOB_PADDING_MULTIPLIER : BLOB_PADDING_MULTIPLIER;
    const padding = Math.max(1, Math.round(BLOB_RADIUS * paddingMultiplier));

    let scrollMinY = Number.POSITIVE_INFINITY;
    let scrollMaxY = Number.NEGATIVE_INFINITY;

    for (const textKey in textPositionCache.bounds) {
      const textBounds = textPositionCache.bounds[textKey];
      if (!textBounds || textBounds.fixed) {
        continue;
      }
      scrollMinY = Math.min(scrollMinY, textBounds.minY);
      scrollMaxY = Math.max(scrollMaxY, textBounds.maxY);
    }

    const fixedPlane = buildPlane({
      bounds: textPositionCache.bounds,
      cache: textPositionCache.cache,
      cols,
      includeFixed: true,
      startY: -padding,
      height: rows + padding * 2
    });

    const hasScrollContent = scrollMinY !== Number.POSITIVE_INFINITY && scrollMaxY !== Number.NEGATIVE_INFINITY;
    const scrollStartY = hasScrollContent ? Math.floor(scrollMinY) - padding : 0;
    const scrollHeight = hasScrollContent ? Math.ceil(scrollMaxY) - scrollStartY + 1 + padding : 0;
    const scrollPlane = buildPlane({
      bounds: textPositionCache.bounds,
      cache: textPositionCache.cache,
      cols,
      includeFixed: false,
      startY: scrollStartY,
      height: scrollHeight
    });

    blobGridCache.current = {
      fixed: fixedPlane,
      scroll: scrollPlane
    };
    needsRebuildRef.current = false;
  }, [size.height, size.width, textPositionCache.bounds, textPositionCache.cache]);

  return {
    blobGridCache,
    needsRebuildRef,
    rebuildCacheTimeoutRef,
    buildBlobCache
  };
};
