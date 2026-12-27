import sitePages from '../assets/site-pages.json';

type Address = Pick<Location, 'pathname' | 'search' | 'hash'>;

const pages: string[] = sitePages.pages;
const aliases: Record<string, string> = sitePages.aliases;

// The page a path stands for: '/coffee/', '/Coffee' and '/coffee.html' are all '/coffee'.
const toPage = (path: string) => {
  const name = path.toLowerCase().replace(/\/+$/, '').replace(/(^|\/)index\.html$|\.html$/, '').replace(/^\/+/, '');
  const page = aliases[`/${name}`] ?? `/${name}`;
  return pages.includes(page) ? page : null;
};

const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

// Until December 2026 pages lived behind a hash: '/#/coffee?photo=1', '/#guide'.
// Those links are printed and posted in many places, so they must keep working.
const readOldAddress = (hash: string) => {
  const [path, search = ''] = decode(hash.slice(1)).split('?');
  if (!hash) return null;
  const page = toPage(path) ?? (path.startsWith('/') ? '/construction' : null);
  return page ? { page, search } : null;
};

/** The address to show for this location, or null when it is right already. */
export const getCleanAddress = ({ pathname, search, hash }: Address): string | null => {
  const old = readOldAddress(hash);
  const query = new URLSearchParams(old?.search);
  new URLSearchParams(search).forEach((value, key) => {
    // The update check adds 'v' to get past cached pages. It has done its work by now.
    if (key !== 'v' && !query.has(key)) query.append(key, value);
  });
  const page = old?.page ?? toPage(pathname) ?? pathname;
  const params = query.toString();
  const address = `${page}${params ? `?${params}` : ''}${old ? '' : hash}`;
  return address === `${pathname}${search}${hash}` ? null : address;
};

/** Call before the app renders: the router then only ever sees the clean address. */
export const installAddressForwarding = () => {
  const forward = () => {
    const address = getCleanAddress(window.location);
    if (address) window.history.replaceState(window.history.state, '', address);
  };
  forward();
  // Also fires when an old link or bookmark is opened in a tab that already shows the site.
  window.addEventListener('popstate', forward);
  return () => window.removeEventListener('popstate', forward);
};

const loadDocument = (url: string) => {
  window.location.href = url;
};

export const isSitePage = (url: string) => {
  const { origin, pathname } = new URL(url, window.location.href);
  return origin === window.location.origin && toPage(pathname) !== null;
};

/** A mail address opens the mail program. The page itself stays as it is. */
export const isMail = (url: string) => url.startsWith('mailto:');

/** Opens a page of the site in place. PDFs, the text edition and other sites load normally. */
export const openLink = (url: string, load = loadDocument) => {
  if (!isSitePage(url)) {
    load(url);
    return;
  }
  window.history.pushState(null, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
};
