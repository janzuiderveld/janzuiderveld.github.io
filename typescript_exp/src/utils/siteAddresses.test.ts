import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCleanAddress, installAddressForwarding, openLink } from './siteAddresses';

const clean = (address: string) => {
  const { pathname, search, hash } = new URL(address, 'https://warana.xyz');
  return getCleanAddress({ pathname, search, hash });
};

describe('getCleanAddress', () => {
  it.each([
    ['/#/', '/'],
    ['/#/about', '/about'],
    ['/#/coffee', '/coffee'],
    ['/#coffee', '/coffee'],
    ['/#guide', '/guide'],
    ['/#guide?photo=1', '/guide?photo=1'],
    ['/#/coffee?photo=1', '/coffee?photo=1'],
    ['/#/coffee%3Fphoto=1', '/coffee?photo=1'],
    ['/#/Coffee/', '/coffee'],
    ['/#/conversations-beyond-the-ordinary', '/conversations-beyond-the-ordinary'],
    ['/#/audio-guide?photo=1', '/guide?photo=1'],
    ['/#/personal-audio-guide', '/guide'],
    ['/#/vending-machine-organoid', '/vending'],
    ['/?utm_source=mail#/coffee?photo=1', '/coffee?photo=1&utm_source=mail'],
    ['/?v=abc123#/fish', '/fish'],
    ['/about#/coffee', '/coffee'],
    ['/#/no-such-page', '/construction']
  ])('forwards the old address %s to %s', (old, address) => {
    expect(clean(old)).toBe(address);
  });

  it.each([
    ['/coffee/', '/coffee'],
    ['/coffee.html', '/coffee'],
    ['/index.html', '/'],
    ['/coffee/index.html?photo=1', '/coffee?photo=1'],
    ['/audio-guide', '/guide'],
    ['/coffee?photo=1&v=abc123', '/coffee?photo=1']
  ])('tidies %s to %s', (address, tidy) => {
    expect(clean(address)).toBe(tidy);
  });

  it.each(['/', '/coffee', '/coffee?photo=1', '/#studio', '/#website', '/#%E0%A4%A', '/unknown'])('leaves %s alone', address => {
    expect(clean(address)).toBeNull();
  });
});

describe('navigation', () => {
  const removers: Array<() => void> = [];
  afterEach(() => {
    removers.splice(0).forEach(remove => remove());
    window.history.replaceState(null, '', '/');
  });

  it('shows the new address before the router reads it', () => {
    window.history.replaceState({ kept: true }, '', '/#/coffee?photo=1');
    const length = window.history.length;
    removers.push(installAddressForwarding());
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/coffee?photo=1');
    expect(window.history.state).toEqual({ kept: true });
    expect(window.history.length).toBe(length);

    const router = vi.fn(() => window.location.pathname);
    window.addEventListener('popstate', router);
    removers.push(() => window.removeEventListener('popstate', router));
    window.history.pushState(null, '', '/#/fish');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(router).toHaveReturnedWith('/fish');
  });

  it('opens a page of the site without loading a document', () => {
    const router = vi.fn(() => window.location.pathname + window.location.search);
    window.addEventListener('popstate', router);
    removers.push(() => window.removeEventListener('popstate', router));
    const length = window.history.length;
    openLink('/microwave?photo=1');
    expect(router).toHaveReturnedWith('/microwave?photo=1');
    expect(window.history.length).toBe(length + 1);
  });

  it.each(['/docs/jzuiderveld_CV.pdf', '/read/', '/read/for-agents/', 'mailto:jan@warana.xyz', 'https://arxiv.org/abs/2601.20546', 'https://example.com/coffee'])('leaves %s to the browser', url => {
    const router = vi.fn();
    const load = vi.fn();
    window.addEventListener('popstate', router);
    removers.push(() => window.removeEventListener('popstate', router));
    openLink(url, load);
    expect(load).toHaveBeenCalledWith(url);
    expect(router).not.toHaveBeenCalled();
  });
});
