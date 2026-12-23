import { describe, expect, it } from 'vitest';
import { resolveVisibleBounds, stackAroundPicture } from './supplementalLayout';

const metrics = { charWidth: 8, charHeight: 13 };
const hero = { minX: 40, maxX: 89, minY: 100, maxY: 139, fixed: false };
const align = { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
// A 400 x 520 file, the shape of the 50 x 40 cell frame, with the object in its middle half.
const subject = { size: [400, 520], left: 0.25, right: 0.75, top: 0.1, bottom: 0.9 } as const;

describe('resolveVisibleBounds', () => {
  it('finds the object inside the empty margins of its file', () => {
    expect(resolveVisibleBounds({ hero, align, subject, objectFit: 'cover', metrics, viewportWidth: 1280 }))
      .toEqual({ left: 52.5, right: 77.5, top: 104, bottom: 136 });
  });

  it('follows the saved offset, scale and stretch of the picture', () => {
    const moved = { offsetX: -5, offsetY: 2, scaleX: 1.2, scaleY: 1.2, stretchX: 1.1, stretchY: 1 };
    const { left, right } = resolveVisibleBounds({ hero, align: moved, subject, objectFit: 'cover', metrics, viewportWidth: 1280 });
    // Frame 35..95, centre 65, object 60 * 0.5 * 1.1 = 33 wide.
    expect(left).toBeCloseTo(48.5);
    expect(right).toBeCloseTo(81.5);
  });

  it('accounts for the empty bands beside a contained picture and for a cropped file', () => {
    const wide = { size: [800, 520], left: 0, right: 1, top: 0, bottom: 1 } as const;
    const contained = resolveVisibleBounds({ hero, align, subject: wide, objectFit: 'contain', metrics, viewportWidth: 1280 });
    expect(contained).toEqual({ left: 40, right: 90, top: 110, bottom: 130 });

    const contentInsets = { left: 0.25, right: 0.25, top: 0.25, bottom: 0.25 };
    const cropped = resolveVisibleBounds({ hero, align, subject, contentInsets, objectFit: 'cover', metrics, viewportWidth: 1280 });
    expect(cropped.left).toBeCloseTo(40);
    expect(cropped.right).toBeCloseTo(90);
  });

  it('stops at the screen edges when the picture is larger than a phone', () => {
    const { left, right } = resolveVisibleBounds({ hero, align, subject, objectFit: 'cover', metrics, viewportWidth: 600 });
    expect(left).toBe(52.5);
    expect(right).toBe(75);
  });
});

describe('stackAroundPicture', () => {
  const picture = { left: 52.5, right: 77.5, top: 104.4, bottom: 136.2 };
  const media = [
    { anchorName: 'film', position: 'above' as const, heightRatio: 9 / 16, gap: 6 },
    { anchorName: 'photo', position: 'below' as const, heightRatio: 1.5, gap: 4 },
    { anchorName: 'reel', position: 'below' as const, heightRatio: 16 / 9, gap: 8 }
  ];

  it('gives everything the exact edges of the picture and its own proportions', () => {
    const bounds = stackAroundPicture({ media, picture, fixed: false, metrics });
    for (const { anchorName, heightRatio } of media) {
      const { minX, maxX, minY, maxY } = bounds[anchorName];
      expect(minX).toBeCloseTo(52.5);
      expect(maxX + 1).toBeCloseTo(77.5);
      expect((maxY - minY + 1) * 13).toBeCloseTo(25 * 8 * heightRatio);
    }
  });

  it('takes the edges of the text when the picture is narrower than it', () => {
    const text = { minX: 33, maxX: 130, minY: 28, maxY: 50, fixed: false };
    const bounds = stackAroundPicture({ media, picture, text, fixed: false, metrics });
    for (const { anchorName, heightRatio } of media) {
      const { minX, maxX, minY, maxY } = bounds[anchorName];
      expect([minX, maxX]).toEqual([33, 130]);
      expect((maxY - minY + 1) * 13).toBeCloseTo(98 * 8 * heightRatio);
    }
    const narrowText = { ...text, minX: 55, maxX: 78 };
    expect(stackAroundPicture({ media, picture, text: narrowText, fixed: false, metrics }))
      .toEqual(stackAroundPicture({ media, picture, fixed: false, metrics }));
  });

  it('stacks on whole rows without closing the gaps', () => {
    const { film, photo, reel } = stackAroundPicture({ media, picture, fixed: false, metrics });
    for (const { minY } of [film, photo, reel]) expect(Number.isInteger(minY)).toBe(true);
    const between = (a: number, b: number, gap: number) => {
      expect(b - a).toBeGreaterThanOrEqual(gap);
      expect(b - a).toBeLessThan(gap + 1);
    };
    between(film.maxY + 1, picture.top, 6);
    between(picture.bottom, photo.minY, 4);
    between(photo.maxY + 1, reel.minY, 8);
  });
});
