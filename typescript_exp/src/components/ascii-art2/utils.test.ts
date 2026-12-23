import { describe, expect, it } from 'vitest';
import { segmentGraphemeCells } from './utils';

const withSegmenter = (input: string) => Array.from(
  new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(input),
  ({ segment, index }) => ({ cell: segment, start: index, end: index + segment.length })
);

describe('segmentGraphemeCells', () => {
  it('gives plain text the same cells as the segmenter, whatever its neighbours', () => {
    const plain = [...Array(0x2600).keys()]
      .map(code => String.fromCharCode(code))
      .filter(char => /[\t\n\x20-\u02ff\u2010-\u2027\u2500-\u25ff]/.test(char));
    expect(plain.length).toBeGreaterThan(900);

    for (const step of [1, 7, 31, 101, 389]) {
      const text = plain.map((_, index) => plain[(index * step) % plain.length]).join('');
      expect(segmentGraphemeCells(text)).toEqual(withSegmenter(text));
    }
  });

  it('keeps combining marks, emoji and line endings in one cell', () => {
    const text = 'Wa\u0301r\u0308\u0323ana \u{1F469}\u200D\u{1F3A8} \u25B6\uFE0F a\r\nb';
    expect(segmentGraphemeCells(text)).toEqual(withSegmenter(text));
    expect(segmentGraphemeCells(text).map(({ cell }) => cell)).toContain('a\u0301');
  });
});
