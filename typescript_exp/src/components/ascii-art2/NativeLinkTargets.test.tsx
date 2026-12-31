import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CHAR_HEIGHT } from './constants';
import NativeLinkTargets from './NativeLinkTargets';
import AsciiArtGenerator from './AsciiArtGenerator';

const href = 'mailto:studio@warana.xyz';
const link = { textKey: 'bio', url: href, startX: 2, endX: 18, y: 92 };
const links = [link, {...link, y: 93}, {...link, textKey:'back', url:'/', y: 2}];
const props = {
  links,
  bounds: { back: { minX: 0, maxX: 7, minY: 1, maxY: 2, fixed: true } },
  labels: { [href]: 'Exhibition loans and commissions', '/': 'Back to warana.xyz' },
  width: 390, height: 844, offset: 0, max: 2950, go: vi.fn(),
};

afterEach(() => { cleanup(); props.go.mockReset(); });

it('can keep a single footer target alongside the existing animated links', async () => {
  vi.useFakeTimers();
  try {
    const content = [
      {text:'[ABOUT](/about)', x:0, y:25, centered:true},
      {text:'[For AI agents](/read/for-agents/)', x:0, y:75, centered:true},
    ];
    const { container } = render(<AsciiArtGenerator textContent={content} disableLinks={false}
      nativeLinkLabels={{ '/read/for-agents/':'For AI agents' }} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(container.querySelector('pre')).not.toHaveAttribute('aria-hidden');
    expect(container.querySelector('pre a[href="/about"]')).toBeInTheDocument();
    expect(container.querySelectorAll('a[href="/read/for-agents/"]')).toHaveLength(1);
    const footer = screen.getByRole('link', {name:'For AI agents'});
    expect(footer.tabIndex).toBe(0);
    expect(footer).toHaveAttribute('href','/read/for-agents/');
    expect(container.querySelector('nav a[href="/about"]')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('keeps one focus target for each destination and brings offscreen links into view', () => {
  const ui = render(<NativeLinkTargets {...props} />);
  const [back, address] = screen.getAllByRole('link');
  expect(screen.getAllByRole('link')).toHaveLength(2);
  expect(address).toHaveAccessibleName('Exhibition loans and commissions');
  expect(address.getAttribute('href')).toBe(href);
  expect(address.getAttribute('target')).toBeNull();
  const backTop = back.style.top;
  address.focus();
  expect(props.go).toHaveBeenCalledOnce();
  const offset = props.go.mock.calls[0][0];
  expect(offset).toBeGreaterThan(0);
  ui.rerender(<NativeLinkTargets {...props} offset={offset} />);
  expect(document.activeElement).toBe(address);
  expect(back.style.top).toBe(backTop);
  expect(parseFloat(address.style.top)).toBeGreaterThan(0);
  expect(parseFloat(address.style.top)).toBeLessThan(800);
});

it('supports keyboard scrolling and leaves modified shortcuts alone', () => {
  render(<NativeLinkTargets {...props} />);
  fireEvent.keyDown(window,{key:'End',metaKey:true});
  expect(props.go).not.toHaveBeenCalled();
  fireEvent.keyDown(window,{key:'End'});
  expect(props.go).toHaveBeenLastCalledWith(props.max);
  fireEvent.keyDown(window,{key:'ArrowDown'});
  expect(props.go).toHaveBeenLastCalledWith(3*CHAR_HEIGHT);
  fireEvent.keyDown(window,{key:'Home'});
  expect(props.go).toHaveBeenLastCalledWith(0);
});

it('switches to a page of the site in place, and leaves new tabs and other links to the browser', () => {
  const router = vi.fn(() => window.location.pathname);
  window.history.replaceState(null, '', '/about');
  window.addEventListener('popstate', router);
  render(<NativeLinkTargets {...props} />);
  const [back, address] = screen.getAllByRole('link');
  // jsdom cannot load documents, so stop what the component leaves to the browser.
  const left = vi.fn((event: Event) => { if (!event.defaultPrevented) { event.preventDefault(); return true; } return false; });
  document.addEventListener('click', left);
  fireEvent.click(back, { metaKey: true });
  fireEvent.click(address);
  expect(left).toHaveNthReturnedWith(1, true);
  expect(left).toHaveNthReturnedWith(2, true);
  expect(router).not.toHaveBeenCalled();
  fireEvent.click(back);
  expect(left).toHaveNthReturnedWith(3, false);
  expect(router).toHaveReturnedWith('/');
  document.removeEventListener('click', left);
  window.removeEventListener('popstate', router);
});
