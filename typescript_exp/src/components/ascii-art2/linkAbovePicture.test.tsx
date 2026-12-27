// @vitest-environment jsdom
import { act } from 'react';
import ReactDOM from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AsciiArtGenerator from './AsciiArtGenerator';
import { CHAR_HEIGHT } from './constants';

// The area around a link reaches six rows below its words. Where a picture begins sooner than
// that, a click on the top of the picture must open the photo, not the link.

const { openLink } = vi.hoisted(() => ({ openLink: vi.fn() }));
vi.mock('../../utils/siteAddresses', async original => ({ ...await original<object>(), openLink }));

const CREDIT = 'https://example.org/license';
const openPhoto = vi.fn();
let container: HTMLDivElement;
let root: ReactDOM.Root;

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date', 'performance'] });
  sessionStorage.setItem('homeIntroRippleSeen', 'true');
  openLink.mockClear();
  openPhoto.mockClear();
  container = document.body.appendChild(document.createElement('div'));
  root = ReactDOM.createRoot(container);
  const picture = Array.from({ length: 12 }, () => '#'.repeat(30)).join('\n');
  await act(async () => root.render(<AsciiArtGenerator
    textContent={[
      { name: 'text', text: `[[license of the photo]](${CREDIT})`, x: 0, y: 2, fixed: false, maxWidthPercent: 60, alignment: 'left' },
      { name: 'hero', text: picture, x: 0, y: 5, fixed: false, preserveSpaces: true, alignment: 'left' }
    ]}
    asciiClickTargets={['hero']}
    onAsciiClickStart={openPhoto}
  />));
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  sessionStorage.clear();
  vi.useRealTimers();
});

const box = (element: HTMLElement) => {
  const [left, top, width, height] = [element.style.left, element.style.top, element.style.width, element.style.height].map(parseFloat);
  return { left, top, right: left + width, bottom: top + height };
};
const link = () => container.querySelector<HTMLElement>(`[data-link-overlay="true"][data-url="${CREDIT}"]`)!;
const picture = () => container.querySelector<HTMLElement>('[data-ascii-click-target="hero"]')!;

// jsdom draws nothing, so find what a browser would hit: links lie on top of the picture.
const clickAt = async (clientX: number, clientY: number) => {
  const hit = [link(), picture()].find(element => {
    const { left, top, right, bottom } = box(element);
    return clientX >= left && clientX < right && clientY >= top && clientY < bottom;
  }) ?? container.querySelector('pre')!;
  await act(async () => { hit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
};

const middle = () => (Math.max(box(link()).left, box(picture()).left) + Math.min(box(link()).right, box(picture()).right)) / 2;

it.each([0, 1, 2, 3, 4, 5])('opens the photo on row %i of the picture', async row => {
  await clickAt(middle(), box(picture()).top + (row + 0.5) * CHAR_HEIGHT);
  expect(openLink).not.toHaveBeenCalled();
  expect(openPhoto).toHaveBeenCalledTimes(1);
});

it('still opens the link on its own words', async () => {
  await clickAt(middle(), box(link()).top + 2.5 * CHAR_HEIGHT);
  expect(openLink.mock.calls).toEqual([[CREDIT]]);
  expect(openPhoto).not.toHaveBeenCalled();
});

it('leaves the link the space down to the picture', () => {
  expect(box(link()).bottom).toBe(box(picture()).top);
});
