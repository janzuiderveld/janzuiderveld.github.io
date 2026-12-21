import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AboutPage from './AboutPage';
import artistProfiles from '../assets/artist-profiles.json';
import studioIntro from '../assets/studio-intro.txt?raw';
import studioApproach from '../assets/studio-approach.txt?raw';
import { updateCharMetricsForViewport } from '../components/ascii-art2/constants';
import type { TextContentItem } from '../components/ascii-art2/types';

const capture = vi.fn();
vi.mock('../components/ascii-art2/AsciiArtGenerator', () => ({
  default: ({ textContent }: {textContent: TextContentItem[]}) => {
    capture(textContent);
    return null;
  }
}));
vi.mock('../utils/csv', async importOriginal => ({
  ...await importOriginal<typeof import('../utils/csv')>(), loadCsv: async () => []
}));

describe('ASCII About', () => {
  afterEach(() => {
    cleanup();
    capture.mockClear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([[1280,720], [390,844], [320,568], [900,1600], [844,390], [1024,768]])(
    'shows the studio and ends after the publications at %i × %i',
    async (width, height) => {
      vi.stubGlobal('innerWidth',width);
      vi.stubGlobal('innerHeight',height);
      vi.useFakeTimers();
      const { container } = render(<AboutPage />);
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
      expect(item('bio-middle')).toBeUndefined();
      expect(item('bio-approach')).toBeUndefined();
      expect(items.map(x => x.text).join(' ')).not.toContain(studioApproach.trim());
      expect(item('artist-heading')).toBeUndefined();
      expect(item('artist-bio')).toBeUndefined();
      expect(item('bio-intro').text).toContain('initiated by artist-researcher Jan Zuiderveld. Working at the intersection of artificial intelligence, behavioural psychology and contemporary installation art, the studio investigates the emergence of technological animism in everyday life.');
      expect(studioIntro.trim().split('\n\n')[1]).toBe('We stage encounters in which humans find themselves negotiating new social relationships with intelligent objects. Our installations explore how humour, vulnerability, authority and apparent autonomy make us attribute agency, aliveness and emotional significance to machines.');
      expect(studioIntro).toContain('Our work has been shown across Europe, Asia and North America. In 2024, Conversations Beyond the Ordinary received an Honorary Mention at the Prix Ars Electronica.');
      expect(studioIntro).not.toMatch(/We embed algorithms|Canada, Qatar/);
      const transcript = container.querySelector('.ascii-transcript')!;
      expect(transcript.querySelector('h1')?.textContent).toBe('About warana.xyz');
      expect(transcript.querySelector('p')?.textContent).toBe(studioIntro);
      expect(Array.from(transcript.querySelectorAll('h2'), h => h.textContent)).toEqual(['Selected presentations','Selected awards','Selected publications']);
      expect(transcript.textContent).not.toContain('Our inquiry into technological animism');
      expect(transcript.textContent).toContain('Towards Lightweight Controllable Audio Synthesis');
      expect(transcript.textContent).toContain('Pre-sense: The Topology of the Unmanifest');
      expect(transcript.textContent).toContain('KIKK Festival');
      expect(transcript.textContent).not.toContain('GenAI on the fly');
      expect(transcript.textContent).not.toContain('Jan Zuiderveld is a Dutch artist');
      expect(item('jan').text).toContain('[[Scholar](https://scholar.google.com/citations?user=mTZpgswAAAAJ&hl=en)]');
      expect(artistProfiles.cv).toMatch(/^\/docs\/jzuiderveld_CV\.pdf\?v=[0-9a-f]{12}$/);
      expect(item('jan').text).toContain('[[CV](' + artistProfiles.cv + ')]');
      expect(item('jan').fixed).toBe(width >= height && width >= 1120);
      expect(item('exhibitions-blob').anchorTo).toBe('bio-intro');
      expect(item('awards-blob').anchorTo).toBe('exhibitions-blob');
      expect(item('publications-blob').anchorTo).toBe('awards-blob');
      expect(items.at(-1)?.name).toBe('publications-blob');
    }
  );
});

it('uses the larger phone text only for About, then restores the standard grid', () => {
  expect(updateCharMetricsForViewport(390, 12).charHeight).toBe(12);
  expect(updateCharMetricsForViewport(390).charHeight).toBe(9);
  expect(updateCharMetricsForViewport(1280, 12).charHeight).toBe(13);
});
