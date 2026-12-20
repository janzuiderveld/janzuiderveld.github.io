import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AboutPage from './AboutPage';
import artistProfiles from '../assets/artist-profiles.json';
import studioIntro from '../assets/studio-intro.txt?raw';
import studioApproach from '../assets/studio-approach.txt?raw';
import { BLOB_PADDING, updateCharMetricsForViewport } from '../components/ascii-art2/constants';
import type { TextContentItem } from '../components/ascii-art2/types';

const capture = vi.fn();
vi.mock('../components/ascii-art2/AsciiArtGenerator', () => ({
  default: ({ textContent }: {textContent: TextContentItem[]}) => {
    capture(textContent);
    return null;
  }
}));
vi.mock('../utils/csv', () => ({loadCsv: async () => []}));

describe('ASCII About', () => {
  afterEach(() => {
    cleanup();
    capture.mockClear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([[1280,720], [390,844], [900,1600], [844,390], [1024,768]])(
    'preserves the studio and places the artist between Approach and the archive at %i × %i',
    async (width, height) => {
      vi.stubGlobal('innerWidth',width);
      vi.stubGlobal('innerHeight',height);
      vi.useFakeTimers();
      render(<AboutPage />);
      await act(async () => {await vi.advanceTimersByTimeAsync(100)});
      const items = capture.mock.calls.at(-1)?.[0] as TextContentItem[];
      const item = (name:string) => items.find(entry => entry.name === name)!;
      expect(item('back').text).toBe('[[<<<]](#/)');
      expect(items.some(entry=>entry.text.includes('/read/'))).toBe(false);
      expect(item('bio-intro').text).toBe(
        studioIntro.trimEnd() + '\n\nExhibition loans and commissions\n[[studio@warana.xyz](mailto:studio@warana.xyz)]'
      );
      expect(item('jan').text).toContain('[[jan@warana.xyz](mailto:jan@warana.xyz)]');
      expect(items.map(x => x.text).join(' ')).not.toMatch(/#\/commissions|#studio|private preview/i);
      expect(item('back').fixed).toBe(width >= height && width >= 1120);
      expect(item('bio-middle').text).toBe(studioApproach.trimEnd());
      expect(item('bio-approach').anchorTo).toBe('bio-intro');
      expect(item('bio-middle').anchorTo).toBe('bio-approach');
      expect(item('artist-heading')).toMatchObject({
        anchorTo: 'bio-middle', text: 'JAN ZUIDERVELD', fontName: item('bio-approach').fontName,
        anchorPoint: 'bottomLeft', anchorOffsetX: BLOB_PADDING, centered: false, x: 0
      });
      const bio = item('artist-bio');
      expect(bio).toMatchObject({
        anchorTo: 'artist-heading', alignment: item('bio-middle').alignment,
        maxWidthPercent: item('bio-middle').maxWidthPercent
      });
      expect(bio.text.split('\n\n')).toHaveLength(3);
      expect(bio.text).toContain('technological animism in everyday life.');
      expect(bio.text).toContain('broadcast cameras and other familiar infrastructures');
      expect(bio.text).toMatch(/changing politics of human-machine relations\.$/);
      expect(item('jan').text).toContain('[[Scholar](https://scholar.google.com/citations?user=mTZpgswAAAAJ&hl=en)]');
      expect(artistProfiles.cv).toMatch(/^\/docs\/jzuiderveld_CV\.pdf\?v=[0-9a-f]{12}$/);
      expect(item('jan').text).toContain('[[CV](' + artistProfiles.cv + ')]');
      expect(item('jan').fixed).toBe(width >= height && width >= 1120);
      expect(item('exhibitions-blob').anchorTo).toBe('artist-bio');
      expect(item('awards-blob').anchorTo).toBe('exhibitions-blob');
    }
  );
});

it('uses the larger phone text only for About, then restores the standard grid', () => {
  expect(updateCharMetricsForViewport(390, 12).charHeight).toBe(12);
  expect(updateCharMetricsForViewport(390).charHeight).toBe(9);
  expect(updateCharMetricsForViewport(1280, 12).charHeight).toBe(13);
});
