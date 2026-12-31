import { useEffect, type MouseEvent } from 'react';
import { CHAR_HEIGHT, CHAR_WIDTH } from './constants';
import type { LinkPosition, TextPositionCacheResult } from './types';
import { isSitePage, openLink } from '../../utils/siteAddresses';

interface Props {
  ariaLabel?: string;
  links: LinkPosition[];
  bounds: TextPositionCacheResult['bounds'];
  labels: Record<string, string>;
  width: number;
  height: number;
  offset: number;
  max: number;
  go: (offset: number) => void;
}

// Leave new tabs, downloads and other sites to the browser.
const openInPlace = (event: MouseEvent<HTMLAnchorElement>, url: string) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !isSitePage(url)) return;
  event.preventDefault();
  openLink(url);
};

// The animated grid paints the letters. Keep real anchors outside the frame
// writer so a full word has one stable focus target as the background moves.
export default function NativeLinkTargets({ ariaLabel = 'About', links, bounds, labels, width, height, offset, max, go }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const step = CHAR_HEIGHT * 3;
      const page = Math.floor(height * 0.8 / CHAR_HEIGHT) * CHAR_HEIGHT;
      const moves: Record<string, number> = {
        ArrowUp: -step, ArrowDown: step, PageUp: -page, PageDown: page,
        Home: -max, End: max, ' ': event.shiftKey ? -page : page
      };
      if (!Object.prototype.hasOwnProperty.call(moves, event.key)) return;
      event.preventDefault();
      go(Math.min(max, Math.max(0, offset + moves[event.key])));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [height, max, offset, go]);

  const seen = new Set<string>();
  const ordered = [...links].sort((a,b) => a.y - b.y || a.startX - b.startX);
  return <nav aria-label={ariaLabel} className="ascii-native-links">
    {ordered.map((link, index) => {
      const { url, startX, endX } = link;
      const first = !seen.has(url);
      seen.add(url);
      const fixed = bounds[link.textKey]?.fixed;
      const row = link.y - (fixed ? 0 : Math.floor(offset / CHAR_HEIGHT));
      const rows = Math.floor(height / CHAR_HEIGHT);
      const reveal = () => {
        if (!fixed && (row < 0 || row >= rows)) {
          go(Math.min(max, Math.max(0, (link.y - Math.round(rows * 0.4)) * CHAR_HEIGHT)));
        }
      };
      const padding = endX - startX < 21 ? 9 : 3;
      const left = Math.max(0, Math.floor(startX * CHAR_WIDTH) - padding);
      const h = Math.min(24, CHAR_HEIGHT * 2);
      const style = {
        left, top: Math.round(row * CHAR_HEIGHT + (CHAR_HEIGHT - h) / 2),
        width: Math.min(width - left, Math.ceil((endX - startX + 1) * CHAR_WIDTH) + padding * 2),
        height: h
      };
      return <a key={url + '-' + index} href={url} data-link-overlay="true" data-href={url}
        aria-label={labels[url] || url} aria-hidden={!first || undefined}
        tabIndex={first ? 0 : -1} style={style} onFocus={reveal}
        onClick={event => openInPlace(event, url)}
        rel="noreferrer noopener" target={url.startsWith('https:') ? '_blank' : undefined} />;
    })}
  </nav>;
}
