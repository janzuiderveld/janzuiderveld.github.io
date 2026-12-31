import { cleanup, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from './HomePage';
import { BLOB_PADDING, BLOB_REACH_ROWS } from '../components/ascii-art2/constants';
import { buildPlane } from '../components/ascii-art2/hooks/useBlobCache';
import type { AsciiLayoutInfo } from '../components/ascii-art2/types';

const asciiArtGeneratorSpy = vi.fn();

vi.mock('../components/ascii-art2/AsciiArtGenerator', () => ({
  default: (props: unknown) => {
    asciiArtGeneratorSpy(props);
    return <div data-testid="ascii-art-generator" />;
  }
}));

vi.mock('../utils/csv', async importOriginal => ({
  ...await importOriginal<typeof import('../utils/csv')>(),
  loadCsv: vi.fn(async () => [])
}));

describe('HomePage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    asciiArtGeneratorSpy.mockReset();
    window.sessionStorage.setItem('homeIntroRippleSeen', 'true');
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([[1440,900],[1280,720],[390,844],[320,640]])(
    'keeps the five-row xyz drawing behind the A at %i by %i',
    async (width,height) => {
      vi.stubGlobal('innerWidth',width);
      vi.stubGlobal('innerHeight',height);
      render(<HomePage />);
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      const { textContent, mobileScale } = asciiArtGeneratorSpy.mock.calls.at(-1)![0];
      const item = (name:string) => textContent.find((t:{name:string}) => t.name === name);
      const rows = item('title').preRenderedAscii.split('\n');
      expect(rows).toHaveLength(5);
      // The centre of WARANA must stay put. Its final row also carries the subtitle dot.
      expect(rows[0].indexOf('\\')).toBe(3);
      expect(item('subtitle').text).toBe('.');
      expect(rows.map((s:string) => s.slice(3 + 55))).toEqual(['x','↑','│ y','\\↗','_\\─→z']);
      expect(rows[4].length).toBe(63);
      const cellHeight = width < 760 ? (mobileScale ?? 9) : 13;
      expect(Math.floor(width / (cellHeight * .6))).toBeGreaterThanOrEqual(rows[4].length + 2);
      expect(item('about').anchorOffsetY).toBeLessThanOrEqual(Math.ceil(height / cellHeight) - 13);
      if (height >= 844) expect(item('about').anchorOffsetY).toBe(50);
    }
  );

  it('lists Security Machine once directly below Personal Audio Guide', async () => {
    render(<HomePage />);

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });

    expect(screen.getByTestId('ascii-art-generator')).toBeInTheDocument();
    expect(asciiArtGeneratorSpy).toHaveBeenCalled();

    const lastCall = asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as {
      textContent?: Array<{
        name?: string;
        text?: string;
        anchorTo?: string;
      }>;
    };

    const menu = lastCall.textContent?.find(item => item.name === 'about')?.text;
    expect(menu).toBe('–   [ABOUT](/about)   –');
    expect(lastCall.textContent?.slice(0, -1).some(item => item.text?.includes('/read/'))).toBe(false);
    expect(lastCall.textContent?.map(item => item.text).join(' ')).not.toMatch(/commissions/i);
    const workItems = (lastCall.textContent ?? []).filter(item => item.name?.startsWith('work-'));

    expect(workItems.filter(item => item.text?.includes('/security'))).toHaveLength(1);
    expect(workItems.slice(0, 5)).toEqual([
      expect.objectContaining({
        name: 'work-guide',
        text: '[[Personal Audio Guide]](/guide)',
        anchorTo: 'upcoming'
      }),
      expect.objectContaining({
        name: 'work-security',
        text: '[[Security Machine]](/security)',
        anchorTo: 'work-guide'
      }),
      expect.objectContaining({
        name: 'work-biodiesellm',
        text: '[[B10d13$3L-LLM]](/biodiesellm)',
        anchorTo: 'work-security'
      }),
      expect.objectContaining({
        name: 'work-vending',
        text: '[[Vending Machine Organoid]](/vending)',
        anchorTo: 'work-biodiesellm'
      }),
      expect.objectContaining({
        name: 'work-camera',
        anchorTo: 'work-vending'
      })
    ]);
  });

  it('places a single invitation below the final work with two clear rows between the clouds', async () => {
    render(<HomePage />);
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    const { textContent, nativeLinkLabels, disableLinks } = asciiArtGeneratorSpy.mock.calls.at(-1)![0];
    expect(textContent.at(-2).name).toBe('work-lasers');
    expect(textContent.at(-1)).toMatchObject({
      text: '[For AI agents](/read/for-agents/)', centered: true, x: 0,
      anchorTo: 'work-lasers', anchorPoint: 'bottomCenter',
      anchorOffsetY: 2 * BLOB_REACH_ROWS + 3 - BLOB_PADDING
    });
    expect(nativeLinkLabels).toEqual({ '/read/for-agents/': 'For AI agents' });
    expect(disableLinks).toBe(false);
  });

  it('heads the works with a centred title in the style of the upcoming list', async () => {
    render(<HomePage />);

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });

    const items = asciiArtGeneratorSpy.mock.calls.at(-1)?.[0].textContent as Array<Record<string, unknown>>;
    const heading = items.findIndex(item => item.name === 'works-heading');
    const firstWork = items.findIndex(item => item.name === 'work-guide');

    expect(items[heading]).toMatchObject({ text: '==Works==', centered: true, x: 0, anchorTo: 'upcoming' });
    expect(heading).toBe(firstWork - 1);
    expect(items[heading].anchorPoint).toBe(items[firstWork].anchorPoint);
    expect(items[heading].anchorOffsetY).toBe(Number(items[firstWork].anchorOffsetY) - 4);

    // The bottom of a text's bounds lies BLOB_PADDING rows below its last line.
    const headingRow = BLOB_PADDING + Number(items[heading].anchorOffsetY);
    const cloud = (y: number) => [{ char: 'x', startX: 0, endX: 1, y }];
    const bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0, fixed: false };
    const plane = buildPlane({
      bounds: { upcoming: bounds, works: bounds },
      cache: { upcoming: cloud(0), works: cloud(headingRow) } as never,
      cols: 1,
      includeFixed: false,
      startY: 0,
      height: headingRow
    });
    const openRows = Array.from({ length: plane.height }, (_, row) => (
      plane.grid.subarray(row * plane.width, (row + 1) * plane.width).every(cell => cell === 0)
    ));
    // Exactly one row of ASCII always runs between the two clouds.
    expect(openRows.filter(Boolean)).toHaveLength(1);
  });

  it('keeps the upcoming fallback content synchronized with the public event list', async () => {
    render(<HomePage />);

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });

    const lastCall = asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as {
      textContent?: Array<{
        name?: string;
        text?: string;
      }>;
    };

    const upcomingText = (lastCall.textContent ?? []).find(item => item.name === 'upcoming')?.text;

    expect(upcomingText).not.toContain('The Founding Assembly for Machine Consciousness Research');
    expect(upcomingText).not.toContain('Lighthaven (Berkeley, CA, US)');
    expect(upcomingText).not.toContain('Dutch, More or Less');
    expect(upcomingText).toContain('==Semi-permanent installation==');
    expect(upcomingText).toContain('//California Institute for Machine Consciousness (San Francisco, US)//');
    expect(upcomingText).toContain('1/6/2026 > ?');
    expect(upcomingText).toContain('==Hello Worlds!==');
    expect(upcomingText).toContain('//Ars Electronica Center (Linz, AT)//');
    expect(upcomingText).toContain('9/9/2026 > ?');
    expect(upcomingText).toContain('==Pre-sense: The Topology of the Unmanifest==');
    expect(upcomingText).toContain('19/12/2026 > 16/01/2027');
    expect(upcomingText).not.toMatch(/KIKK|798 Multidisciplinary Residency|2025/);
  });

  it('applies the automatic home layout correction once per viewport/content generation', async () => {
    render(<HomePage />);

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });

    const firstProps = asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as {
      onLayoutChange?: (layout: AsciiLayoutInfo) => void;
    };

    await act(async () => {
      firstProps.onLayoutChange?.({
        namedBounds: {},
        namedRawBounds: {
          upcoming: { minX: 0, maxX: 10, minY: 100, maxY: 110, fixed: false }
        },
        size: { width: 1706, height: 1650 }
      });
      await Promise.resolve();
    });

    const afterFirstCorrection = asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as {
      initialScrollOffset?: number;
      onLayoutChange?: (layout: AsciiLayoutInfo) => void;
      textContent?: Array<{ name?: string; y?: number }>;
    };
    const callCountAfterFirstCorrection = asciiArtGeneratorSpy.mock.calls.length;
    const titleAfterFirstCorrection = afterFirstCorrection.textContent?.find(item => item.name === 'title');

    expect(afterFirstCorrection.initialScrollOffset).toBe(0);
    expect(titleAfterFirstCorrection?.y).toBeGreaterThan(50);

    await act(async () => {
      afterFirstCorrection.onLayoutChange?.({
        namedBounds: {},
        namedRawBounds: {
          upcoming: { minX: 0, maxX: 10, minY: 320, maxY: 330, fixed: false }
        },
        size: { width: 1706, height: 1650 }
      });
      await Promise.resolve();
    });

    expect(asciiArtGeneratorSpy.mock.calls.length).toBe(callCountAfterFirstCorrection);
    expect((asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as { initialScrollOffset?: number }).initialScrollOffset).toBe(0);
  });
});
