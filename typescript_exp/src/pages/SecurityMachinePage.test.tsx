import { act, cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type PhotoModeScene from '../components/photorealistic/PhotoModeScene';
import App from '../App';

const scene = vi.fn<(props: ComponentProps<typeof PhotoModeScene>) => null>(() => null);
vi.mock('../components/photorealistic/PhotoModeScene', () => ({
  default: (props: ComponentProps<typeof PhotoModeScene>) => scene(props)
}));

describe('Security Machine', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    scene.mockClear();
  });

  it.each(['/security', '/security?photo=1'])('reveals the white-background scanner at %s', async path => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    await waitFor(() => expect(scene).toHaveBeenCalled());
    const props = scene.mock.lastCall![0];
    const block = (name: string) => props.textContent.find(item => item.name === name);
    expect(block('title')?.text).toBe('Security Machine');
    expect(block('title-callout')?.text).toContain('https://www.boundedspace.cn/exhibitions/45?lang=en');
    expect(block('text')?.anchorOffsetY).toBe(-8);
    expect(block('hero')?.anchorOffsetY).toBe(-10);
    expect(block('text')?.text).toContain('Its X-ray equipment has been removed.');
    expect(block('text')?.text).toContain('It begins to form an image of you. You begin to feel seen.');
    expect(block('photo-link')?.text).toBe('[[VISUALS]](#/security?photo=1)');
    expect(props.autoEnterPhoto).toBe(path.endsWith('?photo=1'));
    expect(props.initialScrollTargetId).toBe('hero');
    expect(props.centerOnEnter).toBe('always');
    expect(props.asciiClickTargets).toEqual(['hero']);
    expect(props.alignmentKey).toBe('security-bounded-space-white');
    expect(props.photoItems).toEqual([expect.objectContaining({
      anchorName: 'hero',
      lowSrc: expect.stringContaining('security-bounded-space-white-web.jpg'),
      highSrc: expect.stringContaining('security-bounded-space-white-web.jpg'),
      alt: expect.stringMatching(/Security Machine.*tray.*BOUNDED SPACE/i),
      filter: 'brightness(1.01)',
      hoverClipPath: expect.stringMatching(/^polygon\(/),
      contentInsets: {
        left: 42 / 1536, right: 42 / 1536,
        top: 32 / 1024, bottom: 6 / 1024
      },
      offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1,
      objectFit: 'contain'
    })]);
    const rows = block('hero')!.preRenderedAscii!.split('\n');
    expect(rows).toHaveLength(37);
    expect(Math.max(...rows.map(row => row.length))).toBe(91);
  });

  it('switches between the compact and desktop drawings without changing the photo proportions', async () => {
    const query = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal('matchMedia', () => query);
    render(<MemoryRouter initialEntries={['/security']}><App /></MemoryRouter>);
    const checkDrawing = (width: number, height: number) => waitFor(() => {
      const hero = scene.mock.lastCall?.[0].textContent.find(item => item.name === 'hero');
      const rows = hero?.preRenderedAscii?.split('\n') ?? [];
      expect(rows).toHaveLength(height);
      expect(Math.max(...rows.map(row => row.length))).toBe(width);
      expect(width * 0.6 / height).toBeCloseTo(1452 / 986, 2);
    });
    await checkDrawing(59, 24);
    for (const compact of [false, true]) {
      act(() => {
        query.matches = compact;
        query.dispatchEvent(new Event('change'));
      });
      if (compact) await checkDrawing(59, 24);
      else await checkDrawing(91, 37);
    }
  });
});
