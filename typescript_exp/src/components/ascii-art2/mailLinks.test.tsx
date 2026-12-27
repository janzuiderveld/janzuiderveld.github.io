// @vitest-environment jsdom
import { act } from 'react';
import ReactDOM from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AsciiArtGenerator from './AsciiArtGenerator';
import { CHAR_HEIGHT } from './constants';

// Every other link fades the page to white and then loads the next one. A mail address loads
// nothing, so the page would stay white.

const { openLink } = vi.hoisted(() => ({ openLink: vi.fn() }));
vi.mock('../../utils/siteAddresses', async original => ({ ...await original<object>(), openLink }));

const MAIL = 'mailto:studio@warana.xyz';
let container: HTMLDivElement;
let root: ReactDOM.Root;

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date', 'performance'] });
  sessionStorage.setItem('homeIntroRippleSeen', 'true');
  openLink.mockClear();
  container = document.body.appendChild(document.createElement('div'));
  root = ReactDOM.createRoot(container);
  await act(async () => root.render(<AsciiArtGenerator textContent={[
    { name: 'work', text: '[[VISUALS]](/coffee)', x: 0, y: 2, fixed: false, maxWidthPercent: 60, alignment: 'left' },
    { name: 'text', text: '[[studio@warana.xyz]](mailto:studio@warana.xyz)', x: 0, y: 24, fixed: false, maxWidthPercent: 60, alignment: 'left' }
  ]} />));
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  sessionStorage.clear();
  vi.useRealTimers();
});

const overlay = (url: string) => {
  const found = container.querySelector<HTMLElement>(`[data-link-overlay="true"][data-url="${url}"]`);
  if (!found) throw new Error(`No link to ${url} on the page: ${container.innerHTML.slice(0, 300)}`);
  // The middle of the words. The area around them starts two rows higher.
  const [left, top, width] = [found.style.left, found.style.top, found.style.width].map(parseFloat);
  return { found, clientX: left + width / 2, clientY: top + 2.5 * CHAR_HEIGHT };
};

const click = async (url: string) => {
  const { found, ...point } = overlay(url);
  await act(async () => { found.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...point })); });
};

const touch = async (url: string) => {
  const { found, ...point } = overlay(url);
  const finger = { identifier: 1, target: found, ...point };
  const event = Object.assign(new Event('touchstart', { bubbles: true, cancelable: true }), { touches: [finger], changedTouches: [finger] });
  await act(async () => { found.dispatchEvent(event); });
  return event;
};

// The page lets nothing through while it fades to white.
const isFading = () => (container.firstElementChild as HTMLElement).style.pointerEvents === 'none';

it('opens the mail program at once and keeps the page', async () => {
  await click(MAIL);
  expect(openLink.mock.calls).toEqual([[MAIL]]);
  expect(isFading()).toBe(false);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(openLink).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem('needsWhiteIn')).toBeNull();
});

it('leaves a finger on the address to the browser, so that a swipe scrolls and a tap clicks', async () => {
  expect((await touch(MAIL)).defaultPrevented).toBe(false);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(openLink).not.toHaveBeenCalled();
  expect(isFading()).toBe(false);
});

it('still fades to the next page for every other link', async () => {
  await click('/coffee');
  expect(isFading()).toBe(true);
  expect(openLink).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(openLink.mock.calls).toEqual([['/coffee']]);
});
