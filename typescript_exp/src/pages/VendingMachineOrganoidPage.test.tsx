import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import VendingMachineOrganoidPage from './VendingMachineOrganoidPage';

const projectPageSpy = vi.fn();
vi.mock('../components/ProjectPage', () => ({
  default: (props: unknown) => { projectPageSpy(props); return null; }
}));
const pageProps = () => {
  render(<VendingMachineOrganoidPage />);
  return projectPageSpy.mock.calls.at(-1)![0];
};

describe('VendingMachineOrganoidPage', () => {
  it('uses the approved white-background machine with ASCII matching its cropped proportions', () => {
    const props = pageProps();
    expect(props.photo.src).toContain('vending-white-max-web.jpg');
    expect(props.photo.filter).toBeUndefined();
    expect(props.photo.contentInsets).toEqual({
      left: 118 / 2304, right: 118 / 2304,
      top: 472 / 3600, bottom: 549 / 3600
    });
    const rows = props.asciiArt.split('\n');
    expect(rows).toHaveLength(42);
    expect(rows.every((row: string) => row.length === 56)).toBe(true);
    expect(56 * 0.6 / 42).toBeCloseTo(2068 / 2579, 2);
    expect(props.align).toEqual({ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, stretchX: 1, stretchY: 1 });
    expect(props.photoModeTransformResolver).toBeUndefined();
    const cells = rows.join('');
    expect([...cells].filter(c => c === ' ').length / cells.length).toBeGreaterThan(0.35);
    expect([...cells].filter(c => '#%@'.includes(c)).length).toBeGreaterThan(30);
  });

  it('keeps the collection tray, change tray and shelf edges visible', () => {
    const rows = pageProps().asciiArt.split('\n');
    for (const y of [7, 13, 18, 23, 28]) {
      expect(rows[y].slice(8, 36)).toMatch(/[-_]{20}/);
    }
    for (const [left, top, right, bottom] of [[10, 34, 39, 39], [45, 25, 50, 28], [44, 32, 51, 40]]) {
      expect(rows[top].slice(left + 1, right)).toMatch(/^[-_]+$/);
      expect(rows[bottom].slice(left + 1, right)).toMatch(/^[-_]+$/);
      for (let y = top + 1; y < bottom; y++) {
        expect(rows[y][left]).toBe('|');
        expect(rows[y][right]).toBe('|');
      }
    }
    expect(pageProps().photoAlignmentKey).toBe('vending-white-max');
  });

  it('retains both original Mondriaan photos as supplemental images', () => {
    const props = pageProps();
    expect(props.photoImages).toHaveLength(3);
    expect(props.photoImages[0]).toMatchObject({
      src: expect.stringContaining('conflux_installation_Gaiadrr.jpg'),
      heightRatio: 2 / 3, position: 'below', objectFit: 'contain'
    });
    expect(props.photoImages[1]).toMatchObject({
      src: expect.stringContaining('conflux_visitor_Gaiadrr-web.jpg'),
      heightRatio: 1.5, position: 'below', objectFit: 'contain'
    });
  });

  it('adds the approved keypad portrait without cropping or duplicating the existing monitor photo', () => {
    const photos = pageProps().photoImages.slice(2);
    expect(photos.map((p: {src: string}) => p.src)).toEqual([
      expect.stringContaining('conflux_keypad_Gaiadrr-web.jpg')
    ]);
    for (const photo of photos) {
      expect(photo).toMatchObject({ heightRatio: 1.5, position: 'below', objectFit: 'contain' });
      expect(photo.alt).toContain("Gaia D'Arrigo");
    }
  });

  it('keeps the video and enters photo mode at the video', () => {
    const props = pageProps();
    expect(props.photoVideos).toHaveLength(1);
    expect(props.photoVideos[0].embedSrc).toContain('1179367379');
    expect(props.photoVideos[0]).toMatchObject({ position: 'above', heightRatio: 9 / 16 });
    expect(props.photoInitialScrollTargetId).toBe('hero-video-0');
    expect(props.photoInitialScrollAlignment).toBe('start');
    expect(props.photoInitialScrollPaddingRows).toBe(5);
    expect(props.photoCenterOnEnter).toBe(true);
  });

  it('preserves the agreed text and credits', () => {
    const { text } = pageProps();
    expect(text).toContain('Created in collaboration with Xinyi Zhang, supported by Finalspark, co-produced by V2_ Lab for the Unstable Media as part of the Microdosing A.I. art and technology residencies.');
    expect(text).toContain('The pursuit of efficiency once replaced shopkeepers with vending machines.');
    expect(text).toContain('rhythms.\n\nInside this machine, human brain cells work for coins.');
    expect(text).toContain('Here, coins and keypresses stimulate living neural tissue, whose activity holds your credit and determines what is selected.');
    expect(text).toContain("Photos: Gaia D'Arrigo");
  });
});
