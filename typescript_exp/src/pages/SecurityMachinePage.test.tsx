import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type PhotoModeScene from '../components/photorealistic/PhotoModeScene';
import App from '../App';

const scene = vi.fn<(props: ComponentProps<typeof PhotoModeScene>) => null>(() => null);
vi.mock('../components/photorealistic/PhotoModeScene', () => ({
  default: (props: ComponentProps<typeof PhotoModeScene>) => scene(props)
}));

describe('Security Machine', () => {
  it.each(['/security', '/security?photo=1'])('pairs the scanner with its cutaway at %s', async path => {
    scene.mockClear();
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
    const rows = block('hero')!.preRenderedAscii!.split('\n');
    expect(rows.length).toBeGreaterThan(15);
    expect(Math.max(...rows.map(row => row.length))).toBeLessThanOrEqual(59);
    expect(props.photoItems).toEqual([expect.objectContaining({
      anchorName: 'hero',
      lowSrc: expect.stringContaining('security_cutaway.svg'),
      highSrc: expect.stringContaining('security_cutaway.svg'),
      alt: expect.stringMatching(/cutaway/i),
      objectFit: 'contain'
    })]);
  });
});
