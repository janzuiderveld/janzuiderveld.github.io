import type { CSSProperties } from 'react';
import type { TextBounds } from '../ascii-art2/types';
import { resolvePhotoCropFrameStyle, type PhotoContentInsets } from './PhotorealisticLayer';

// Films and extra photos share the left and right edge of the object in the main
// picture, or of the text on a page whose object is narrower than its text. The
// main pictures are cut-outs with wide empty margins, so the edges of the file or
// its frame would look misaligned.

export type PictureSubject = {
  // Width and height of the file, then the edges of the object as fractions of it.
  size: readonly [number, number];
  left: number;
  right: number;
  top: number;
  bottom: number;
};

type PictureAlign = {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  stretchX?: number;
  stretchY?: number;
};

type CharMetrics = { charWidth: number; charHeight: number };

// Edges in character cells, which may fall inside a cell.
type Edges = { left: number; right: number; top: number; bottom: number };

export type SupplementalMedia = {
  anchorName: string;
  position: 'above' | 'below';
  heightRatio: number;
  gap: number;
};

const percent = (value: CSSProperties['left']) => parseFloat(String(value)) / 100;

export const resolveVisibleBounds = ({
  hero, align, subject, contentInsets, objectFit, metrics, viewportWidth
}: {
  hero: TextBounds;
  align: PictureAlign;
  subject?: PictureSubject;
  contentInsets?: PhotoContentInsets;
  objectFit: CSSProperties['objectFit'];
  metrics: CharMetrics;
  viewportWidth: number;
}): Edges => {
  const { charWidth, charHeight } = metrics;
  // These steps mirror how PhotorealisticLayer draws the picture.
  const frame = {
    left: (hero.minX + align.offsetX) * charWidth,
    top: (hero.minY + align.offsetY) * charHeight,
    width: (hero.maxX - hero.minX + 1) * charWidth * align.scaleX,
    height: (hero.maxY - hero.minY + 1) * charHeight * align.scaleY
  };
  const crop = resolvePhotoCropFrameStyle(contentInsets);
  const image = crop ? {
    left: frame.left + frame.width * percent(crop.left),
    top: frame.top + frame.height * percent(crop.top),
    width: frame.width * percent(crop.width),
    height: frame.height * percent(crop.height)
  } : frame;
  const [fileWidth, fileHeight] = subject?.size ?? [image.width, image.height];
  const fit = objectFit === 'contain' ? Math.min : Math.max;
  const scale = fit(image.width / fileWidth, image.height / fileHeight);

  const edge = (
    fraction: number, start: number, length: number, fileLength: number, stretch: number, frameStart: number, frameLength: number
  ) => {
    const fromCenter = (fraction - 0.5) * fileLength * scale;
    const insideImage = Math.max(-length / 2, Math.min(length / 2, fromCenter));
    const position = start + length / 2 + insideImage * stretch;
    return Math.max(frameStart, Math.min(frameStart + frameLength, position));
  };
  const x = (fraction: number) => {
    const position = edge(fraction, image.left, image.width, fileWidth, align.stretchX ?? 1, frame.left, frame.width);
    return Math.max(0, Math.min(viewportWidth, position)) / charWidth;
  };
  const y = (fraction: number) =>
    edge(fraction, image.top, image.height, fileHeight, align.stretchY ?? 1, frame.top, frame.height) / charHeight;

  return { left: x(subject?.left ?? 0), right: x(subject?.right ?? 1), top: y(subject?.top ?? 0), bottom: y(subject?.bottom ?? 1) };
};

// Places the media above and below the picture, in order, away from it. Every
// item starts on a whole row, so its gap can be up to one row larger than asked.
export const stackAroundPicture = ({ media, picture, text, fixed, metrics }: {
  media: SupplementalMedia[];
  picture: Edges;
  text?: TextBounds;
  fixed: boolean;
  metrics: CharMetrics;
}) => {
  const textIsWider = text !== undefined && text.maxX + 1 - text.minX > picture.right - picture.left;
  const { left, right } = textIsWider ? { left: text.minX, right: text.maxX + 1 } : picture;
  const width = right - left;
  let top = picture.top;
  let bottom = picture.bottom;
  const bounds: Record<string, TextBounds> = {};
  for (const { anchorName, position, heightRatio, gap } of media) {
    const height = width * metrics.charWidth * heightRatio / metrics.charHeight;
    const minY = position === 'above' ? Math.floor(top - gap - height) : Math.ceil(bottom + gap);
    if (position === 'above') top = minY;
    else bottom = minY + height;
    bounds[anchorName] = { minX: left, maxX: right - 1, minY, maxY: minY + height - 1, fixed };
  }
  return bounds;
};
