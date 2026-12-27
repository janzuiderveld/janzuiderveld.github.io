// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrentCharMetrics } from '../ascii-art2/constants';
import PhotoModeScene from './PhotoModeScene';
import type { PhotorealisticLayout } from './PhotorealisticLayer';

const asciiArtGeneratorSpy = vi.fn();
const photorealisticLayerSpy = vi.fn();
const photoHoverSpy = vi.fn();

vi.mock('../ascii-art2/AsciiArtGenerator', async () => {
  const React = await import('react');

  return {
    default: (props: {
      onLayoutChange?: (layout: {
        namedBounds: Record<string, unknown>;
        namedRawBounds: Record<string, unknown>;
        size: { width: number; height: number };
      }) => void;
      scrollToOffset?: number | null;
      externalContainerRef?: React.MutableRefObject<HTMLDivElement | null>;
    }) => {
      asciiArtGeneratorSpy(props);

      React.useEffect(() => {
        props.onLayoutChange?.({
          namedBounds: {
            hero: { minX: 0, maxX: 20, minY: 80, maxY: 100, fixed: false },
            target: { minX: 0, maxX: 20, minY: 100, maxY: 120, fixed: false }
          },
          namedRawBounds: {
            hero: { minX: 0, maxX: 20, minY: 80, maxY: 100, fixed: false },
            target: { minX: 0, maxX: 20, minY: 100, maxY: 120, fixed: false }
          },
          size: {
            width: window.innerWidth,
            height: window.innerHeight
          }
        });
      }, [props.onLayoutChange]);

      return <div ref={props.externalContainerRef} data-testid="ascii-generator" />;
    }
  };
});

vi.mock('./PhotorealisticLayer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./PhotorealisticLayer')>();

  return {
    ...actual,
    default: (props: unknown) => {
      photorealisticLayerSpy(props);
      return null;
    }
  };
});

vi.mock('./PhotoHoverWindow', () => ({
  default: (props: unknown) => { photoHoverSpy(props); return null; },
  getPhotoHoverRadiusPx: () => 0
}));

vi.mock('./InteractiveEmbedFrame', () => ({
  default: () => null
}));

vi.mock('../../utils/browserCapabilities', () => ({
  supportsHoverInteractions: () => false
}));

const setViewportSize = (width: number, height: number) => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    writable: true,
    value: height
  });
};

const getLatestScrollToOffset = () =>
  (asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as { scrollToOffset?: number | null } | undefined)?.scrollToOffset ?? null;

describe('PhotoModeScene resize centering', () => {
  it.each([true, 'always'] as const)('handles an already visible scanner with centerOnEnter=%s', async mode => {
    window.history.replaceState(null, '', '/security');
    const { charHeight } = getCurrentCharMetrics();
    setViewportSize(900, 110 * charHeight);
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} centerOnEnter={mode}
      initialScrollTargetId="hero" photoItems={[{
        id: 'scanner', anchorName: 'hero', lowSrc: '/scanner.svg', highSrc: '/scanner.svg', alt: 'Cutaway'
      }]} />);
    await act(async () => asciiArtGeneratorSpy.mock.lastCall![0].onAsciiClickStart());
    // The test hero spans rows 80–100. Its midpoint should move to row 55 only on opt-in.
    expect(getLatestScrollToOffset()).toBe(mode === 'always' ? 35 * charHeight : null);
  });

  let playSpy: ReturnType<typeof vi.spyOn>;
  let pauseSpy: ReturnType<typeof vi.spyOn>;
  let loadSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    asciiArtGeneratorSpy.mockReset();
    photorealisticLayerSpy.mockReset();
    photoHoverSpy.mockReset();
    playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    loadSpy = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    setViewportSize(1280, 720);
    window.history.replaceState(null, '', '/fish?photo=1');
  });

  afterEach(() => {
    cleanup();
    playSpy.mockRestore();
    pauseSpy.mockRestore();
    loadSpy.mockRestore();
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it.each(['touchend', 'touchcancel', 'multitouch', 'blur'])('follows a finger without consuming scroll input and clears on %s', async ending => {
    window.history.replaceState(null, '', '/coffee');
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} photoItems={[{
      id:'coffee-main', anchorName:'hero',lowSrc:'/coffee.png',highSrc:'/coffee.png',alt:'Coffee'
    }]} />);
    // The mock hero begins at row 80. Bring it into the viewport just as the
    // real shared renderer reports its virtual scroll offset.
    await act(async () => asciiArtGeneratorSpy.mock.calls.at(-1)![0].onScrollOffsetChange(80 * getCurrentCharMetrics().charHeight));
    const target = screen.getByTestId('ascii-generator');
    const point = {identifier:1,clientX:50,clientY:80};
    fireEvent.touchStart(target,{touches:[point],changedTouches:[point]});
    await act(async () => { vi.advanceTimersByTime(20); });
    expect(photoHoverSpy.mock.calls.at(-1)?.[0].isActive).toBe(true);
    const moved = {...point,clientY:110};
    const move = new Event('touchmove',{bubbles:true,cancelable:true});
    Object.defineProperties(move,{touches:{value:[moved]},changedTouches:{value:[moved]}});
    fireEvent(target,move);
    await act(async () => { vi.advanceTimersByTime(20); });
    expect(move.defaultPrevented).toBe(false);
    expect(photoHoverSpy.mock.calls.at(-1)![0].cursorRef.current).toEqual({x:50,y:110});
    if(ending==='multitouch') fireEvent.touchStart(target,{touches:[moved,{...moved,identifier:2}],changedTouches:[moved]});
    else if(ending==='blur') fireEvent.blur(window);
    else fireEvent[ending==='touchend'?'touchEnd':'touchCancel'](target,{touches:[],changedTouches:[moved]});
    await act(async () => { vi.advanceTimersByTime(20); });
    expect(photoHoverSpy.mock.calls.at(-1)?.[0].isActive).toBe(false);
    fireEvent.mouseMove(window,{clientX:50,clientY:110});
    await act(async () => { vi.advanceTimersByTime(20); });
    expect(photoHoverSpy.mock.calls.at(-1)?.[0].isActive).toBe(false);
  });

  it('keeps the ASCII reveal on the rendered character rows after fractional scrolling', async () => {
    window.history.replaceState(null, '', '/vending');
    render(<PhotoModeScene textContent={[]} photoItems={[{
      id: 'vending-main', anchorName: 'hero', lowSrc: '/vending.png', highSrc: '/vending.png', alt: 'Vending'
    }]} />);
    const { charHeight } = getCurrentCharMetrics();
    for (const fraction of [0.1, 0.5, 0.95]) {
      await act(async () => {
        asciiArtGeneratorSpy.mock.calls.at(-1)![0].onScrollOffsetChange((10 + fraction) * charHeight);
      });
      expect(photorealisticLayerSpy.mock.calls.at(-1)![0].scrollOffset).toBe(10 * charHeight);
    }
  });

  it('preserves smooth pixel scrolling in full photo mode', async () => {
    render(<PhotoModeScene textContent={[]} photoItems={[{
      id: 'vending-main', anchorName: 'hero', lowSrc: '/vending.png', highSrc: '/vending.png', alt: 'Vending'
    }]} autoEnterPhoto />);
    await act(async () => { vi.runOnlyPendingTimers(); });
    await act(async () => { vi.advanceTimersByTime(3000); });
    await act(async () => {
      asciiArtGeneratorSpy.mock.calls.at(-1)![0].onScrollOffsetChange(123.75);
    });
    expect(photorealisticLayerSpy.mock.calls.at(-1)![0].scrollOffset).toBe(123.75);
  });

  it('keeps both fades aligned to the ASCII rows, including the first entry', async () => {
    window.history.replaceState(null, '', '/coffee');
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} photoItems={[{
      id: 'coffee', anchorName: 'hero', lowSrc: '/coffee.png', highSrc: '/coffee.png', alt: 'Coffee'
    }]} />);
    const { charHeight } = getCurrentCharMetrics();
    const offset = 80.7 * charHeight;
    await act(async () => asciiArtGeneratorSpy.mock.calls.at(-1)![0].onScrollOffsetChange(offset));
    await act(async () => asciiArtGeneratorSpy.mock.calls.at(-1)![0].onAsciiClickStart());
    // Both opacity targets must change in the same commit, without an extra rAF.
    expect(photorealisticLayerSpy.mock.calls.at(-1)![0].opacity).toBe(1);
    expect(photorealisticLayerSpy.mock.calls.at(-1)![0].scrollOffset).toBe(80 * charHeight);
    await act(async () => vi.advanceTimersByTime(1100));
    await act(async () => (window as typeof window & { __projectPhotoMode?: { exit: () => void } }).__projectPhotoMode?.exit());
    expect(photorealisticLayerSpy.mock.calls.at(-1)![0].scrollOffset).toBe(80 * charHeight);
  });

  it('only accepts artwork bounds for photo entry, independent of the photo alignment or peek radius', async () => {
    window.history.replaceState(null, '', '/coffee');
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} photoItems={[{
      id: 'coffee', anchorName: 'hero', lowSrc: '/coffee.png', highSrc: '/coffee.png', alt: 'Coffee', offsetX: 50
    }]} />);
    const { charWidth, charHeight } = getCurrentCharMetrics();
    await act(async () => asciiArtGeneratorSpy.mock.calls.at(-1)![0].onScrollOffsetChange(80 * charHeight));
    const hit = asciiArtGeneratorSpy.mock.calls.at(-1)![0].asciiClickHitTest;
    expect(hit(10 * charWidth, 10 * charHeight)).toBe(true);
    expect(hit(10 * charWidth, -1)).toBe(false);
    expect(hit(21 * charWidth + 1, 10 * charHeight)).toBe(false);
    expect(hit(10 * charWidth, 21 * charHeight + 1)).toBe(false);
  });

  it('defers offscreen video startup until the entry fade finishes', async () => {
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} photoItems={[{
      id: 'coffee', anchorName: 'hero', lowSrc: '/coffee.png', highSrc: '/coffee.png', alt: 'Coffee'
    }, {
      id: 'offscreen', anchorName: 'target', offsetY: 100, mediaType: 'video', kind: 'file', videoSrc: '/video.mp4', alt: 'Video'
    }]} />);
    await act(async () => asciiArtGeneratorSpy.mock.calls.at(-1)![0].onAsciiClickStart());
    expect(document.querySelector('video')).toBeNull();
    await act(async () => vi.advanceTimersByTime(1100));
    expect(document.querySelector('video')).not.toBeNull();
  });

  it('settles first-entry centering before starting either fade', async () => {
    window.history.replaceState(null, '', '/coffee');
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} centerOnEnter initialScrollTargetId="target" photoItems={[{
      id: 'coffee', anchorName: 'hero', lowSrc: '/coffee.png', highSrc: '/coffee.png', alt: 'Coffee'
    }]} />);
    await act(async () => asciiArtGeneratorSpy.mock.calls.at(-1)![0].onAsciiClickStart());
    expect(getLatestScrollToOffset()).not.toBeNull();
    expect(photorealisticLayerSpy.mock.calls.at(-1)![0].opacity).toBe(0);
    await act(async () => vi.advanceTimersByTime(50));
    expect(photorealisticLayerSpy.mock.calls.at(-1)![0].opacity).toBe(1);
  });

  it('makes room for media above the first row in the photo view only, and fades it out in place', async () => {
    window.history.replaceState(null, '', '/microwave');
    const film = { minX: 0, maxX: 20, minY: -15, maxY: 60, fixed: false };
    const addFilm = ({ rawBounds, paddedBounds }: PhotorealisticLayout) => (
      { rawBounds: { ...rawBounds, film }, paddedBounds: { ...paddedBounds, film } }
    );
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} centerOnEnter layoutAugmenter={addFilm}
      initialScrollTargetId="film" initialScrollAlignment="start" initialScrollPaddingRows={5} photoItems={[{
        id: 'microwave', anchorName: 'hero', lowSrc: '/microwave.png', highSrc: '/microwave.png', alt: 'Microwave'
      }, {
        id: 'film', anchorName: 'film', mediaType: 'video', kind: 'file', videoSrc: '/film.mp4', alt: 'Film'
      }]} />);
    const { charHeight } = getCurrentCharMetrics();
    const page = () => asciiArtGeneratorSpy.mock.calls.at(-1)![0];
    const photos = () => photorealisticLayerSpy.mock.calls.at(-1)![0];
    expect(page()).toMatchObject({ roomAbove: 20 * charHeight, roomAboveOpen: false });

    await act(async () => page().onAsciiClickStart());
    expect(page()).toMatchObject({ scrollToOffset: -20 * charHeight, roomAboveOpen: true });
    await act(async () => page().onScrollOffsetChange(-20 * charHeight));
    await act(async () => vi.advanceTimersByTime(1100));
    await act(async () => (window as typeof window & { __projectPhotoMode?: { exit: () => void } }).__projectPhotoMode?.exit());
    expect(page()).toMatchObject({ scrollToOffset: null, roomAboveOpen: false });
    await act(async () => page().onScrollOffsetChange(0));
    expect(photos().scrollOffset).toBe(-20 * charHeight);
  });

  it('ends the photo view below its lowest photo, while the ASCII page goes on to the text under it', async () => {
    window.history.replaceState(null, '', '/microwave');
    render(<PhotoModeScene textContent={[]} asciiClickTargets={['hero']} photoItems={[{
      id: 'microwave', anchorName: 'hero', lowSrc: '/microwave.png', highSrc: '/microwave.png', alt: 'Microwave'
    }]} />);
    const { charHeight } = getCurrentCharMetrics();
    const page = () => asciiArtGeneratorSpy.mock.calls.at(-1)![0];
    expect(page().maxScrollHeight).toBe(121 * charHeight);
    await act(async () => page().onAsciiClickStart());
    expect(page().maxScrollHeight).toBe(101 * charHeight);
    await act(async () => vi.advanceTimersByTime(1100));
    await act(async () => (window as typeof window & { __projectPhotoMode?: { exit: () => void } }).__projectPhotoMode?.exit());
    expect(page().maxScrollHeight).toBe(121 * charHeight);
  });

  it('recenters the active photo entry target after viewport resize', async () => {
    render(
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'fish-main',
          anchorName: 'hero',
          lowSrc: '/fish.png',
          highSrc: '/fish.png',
          alt: 'Fish'
        }]}
        asciiClickTargets={['hero']}
        autoEnterPhoto={true}
        centerOnLoad={true}
        initialScrollTargetId="target"
      />
    );

    await act(async () => {
      vi.runOnlyPendingTimers();
    });

    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    const { charHeight } = getCurrentCharMetrics();
    const targetCenterRow = 110;
    const expectedInitialOffset = Math.max(0, targetCenterRow - (720 / charHeight) / 2) * charHeight;
    expect(getLatestScrollToOffset()).toBeCloseTo(expectedInitialOffset, 4);

    await act(async () => {
      setViewportSize(1000, 900);
      window.dispatchEvent(new Event('resize'));
      vi.runOnlyPendingTimers();
    });

    const expectedResizedOffset = Math.max(0, targetCenterRow - (900 / charHeight) / 2) * charHeight;
    expect(getLatestScrollToOffset()).toBeCloseTo(expectedResizedOffset, 4);
  });

  it('can align the active photo entry target to the top of the viewport with padding', async () => {
    render(
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'copy-video',
          anchorName: 'hero',
          mediaType: 'video',
          kind: 'file',
          videoSrc: '/copy.mp4',
          alt: 'Copy Machine video'
        }]}
        asciiClickTargets={['hero']}
        autoEnterPhoto={true}
        centerOnLoad={true}
        centerOnEnter={true}
        initialScrollTargetId="target"
        initialScrollAlignment="start"
        initialScrollPaddingRows={5}
      />
    );

    await act(async () => {
      vi.runOnlyPendingTimers();
    });

    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    const { charHeight } = getCurrentCharMetrics();
    const expectedOffset = Math.max(0, 100 - 5) * charHeight;
    expect(getLatestScrollToOffset()).toBeCloseTo(expectedOffset, 4);

    await act(async () => {
      setViewportSize(1000, 900);
      window.dispatchEvent(new Event('resize'));
      vi.runOnlyPendingTimers();
    });

    expect(getLatestScrollToOffset()).toBeCloseTo(expectedOffset, 4);
  });

  it('starts file videos when photo mode becomes visible', async () => {
    render(
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'copy-video',
          anchorName: 'hero',
          mediaType: 'video',
          kind: 'file',
          videoSrc: '/copy.mp4',
          alt: 'Copy Machine video',
          muted: true,
          playsInline: true
        }]}
        asciiClickTargets={['hero']}
      />
    );

    playSpy.mockClear();
    pauseSpy.mockClear();

    await act(async () => {
      (window as typeof window & {
        __projectPhotoMode?: { enter: () => boolean };
      }).__projectPhotoMode?.enter();
      vi.runOnlyPendingTimers();
    });

    const video = document.querySelector('video') as HTMLVideoElement | null;
    expect(video).not.toBeNull();
    expect(playSpy).toHaveBeenCalled();
  });

  it('starts only the first film and pauses it when another one plays', async () => {
    const film = (id: string) => ({
      id, anchorName: 'hero', mediaType: 'video' as const, kind: 'file' as const, videoSrc: `/${id}.mp4`, alt: id, autoplay: true
    });
    render(<PhotoModeScene textContent={[]} photoItems={[film('first'), film('second')]} asciiClickTargets={['hero']} />);
    playSpy.mockClear();
    await act(async () => {
      (window as typeof window & {
        __projectPhotoMode?: { enter: () => boolean };
      }).__projectPhotoMode?.enter();
      vi.runOnlyPendingTimers();
    });

    const [first, second] = [...document.querySelectorAll('video')];
    expect(playSpy.mock.contexts).toContain(first);
    expect(playSpy.mock.contexts).not.toContain(second);
    expect(second.autoplay).toBe(false);

    pauseSpy.mockClear();
    fireEvent.play(second);
    expect(pauseSpy.mock.contexts).toEqual([first]);
    pauseSpy.mockClear();
    fireEvent.play(first);
    expect(pauseSpy.mock.contexts).toEqual([second]);
  });

  it('stops downloading a file video when it leaves the page', async () => {
    const scene = (videoSrc: string) => (
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'copy-video', anchorName: 'hero', mediaType: 'video', kind: 'file', videoSrc, alt: 'Copy Machine video'
        }]}
        asciiClickTargets={['hero']}
      />
    );
    const { rerender, unmount } = render(<StrictMode>{scene('/copy.mp4')}</StrictMode>);
    await act(async () => {
      (window as typeof window & {
        __projectPhotoMode?: { enter: () => boolean };
      }).__projectPhotoMode?.enter();
      vi.runOnlyPendingTimers();
    });

    const video = document.querySelector('video') as HTMLVideoElement;
    expect(video).toHaveAttribute('src', '/copy.mp4');
    // A new item object, as every page render makes, must not restart the video.
    loadSpy.mockClear();
    rerender(<StrictMode>{scene('/copy.mp4')}</StrictMode>);
    expect(document.querySelector('video')).toBe(video);
    expect(video).toHaveAttribute('src', '/copy.mp4');
    expect(loadSpy).not.toHaveBeenCalled();

    // Without a source and a load() call Firefox keeps fetching a removed video.
    unmount();
    expect(video).not.toHaveAttribute('src');
    expect(loadSpy).toHaveBeenCalledTimes(1);
  });

  it('can keep a requested image visible behind the ascii layout for export rendering', async () => {
    render(
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'fish-main',
          anchorName: 'hero',
          lowSrc: '/fish.png',
          highSrc: '/fish.png',
          alt: 'Fish'
        }]}
        asciiClickTargets={['hero']}
        alwaysVisiblePhotoItemIds={['fish-main']}
        disableLinks={true}
      />
    );

    const lastPhotoLayerCall = photorealisticLayerSpy.mock.calls.at(-1)?.[0] as {
      items?: Array<{ id: string }>;
      isVisible?: boolean;
      opacity?: number;
      isInteractive?: boolean;
      showHighRes?: boolean;
      zIndex?: number;
    };
    const lastAsciiCall = asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as {
      disableLinks?: boolean;
      asciiClickTargets?: string[];
      suppressTextCharacters?: boolean;
    };

    expect(lastPhotoLayerCall.items?.map(item => item.id)).toEqual(['fish-main']);
    expect(lastPhotoLayerCall.isVisible).toBe(true);
    expect(lastPhotoLayerCall.opacity).toBe(1);
    expect(lastPhotoLayerCall.isInteractive).toBe(false);
    expect(lastPhotoLayerCall.showHighRes).toBe(true);
    expect(lastPhotoLayerCall.zIndex).toBe(0);
    expect(lastAsciiCall.disableLinks).toBe(true);
    expect(lastAsciiCall.suppressTextCharacters).toBe(false);
    expect(lastAsciiCall.asciiClickTargets).toEqual([]);
  });

  it('publishes the requested primary photo metadata for pdf export composition', async () => {
    render(
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'fish-main',
          anchorName: 'hero',
          lowSrc: '/fish-low.png',
          highSrc: '/fish-high.png',
          alt: 'Fish',
          contentInsets: {
            top: 0.125,
            right: 0,
            bottom: 0,
            left: 0
          }
        }]}
        asciiClickTargets={[]}
        disableLinks={true}
        exportMetadataKey="This is not a fish"
        exportPrimaryPhotoItemId="fish-main"
      />
    );

    await act(async () => {
      vi.runOnlyPendingTimers();
    });

    const exportData = (
      window as typeof window & {
        __projectPdfExport?: {
          primaryPhotoItem?: {
            id: string;
            highSrc: string;
            lowSrc: string;
            contentInsets?: { top: number; right: number; bottom: number; left: number };
          } | null;
          photoRects?: Record<string, { width: number; height: number }>;
        };
      }
    ).__projectPdfExport;

    expect(exportData?.primaryPhotoItem).toEqual(expect.objectContaining({
      id: 'fish-main',
      highSrc: '/fish-high.png',
      lowSrc: '/fish-low.png',
      contentInsets: {
        top: 0.125,
        right: 0,
        bottom: 0,
        left: 0
      }
    }));
    expect(exportData?.photoRects?.['fish-main']).toEqual(expect.objectContaining({
      width: expect.any(Number),
      height: expect.any(Number)
    }));
  });

  it('can suppress visible ascii text while keeping the blob field for background-only export', async () => {
    render(
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'fish-main',
          anchorName: 'hero',
          lowSrc: '/fish.png',
          highSrc: '/fish.png',
          alt: 'Fish'
        }]}
        asciiClickTargets={['hero']}
        alwaysVisiblePhotoItemIds={['fish-main']}
        disableLinks={true}
        exportBackgroundOnly={true}
      />
    );

    const lastAsciiCall = asciiArtGeneratorSpy.mock.calls.at(-1)?.[0] as {
      suppressTextCharacters?: boolean;
    };

    expect(photorealisticLayerSpy).not.toHaveBeenCalled();
    expect(lastAsciiCall.suppressTextCharacters).toBe(true);
  });

  it('applies photo-mode-only transform overrides after entering photo mode', async () => {
    const photoModeTransformResolver = vi.fn(() => ({ offsetX: 12 }));

    render(
      <PhotoModeScene
        textContent={[]}
        photoItems={[{
          id: 'fish-main',
          anchorName: 'hero',
          lowSrc: '/fish.png',
          highSrc: '/fish.png',
          alt: 'Fish',
          offsetX: 0
        }]}
        asciiClickTargets={['hero']}
        photoModeTransformResolver={photoModeTransformResolver}
      />
    );

    await act(async () => {
      (window as typeof window & {
        __projectPhotoMode?: { enter: () => boolean };
      }).__projectPhotoMode?.enter();
      vi.runOnlyPendingTimers();
    });

    const lastPhotoLayerCall = photorealisticLayerSpy.mock.calls.at(-1)?.[0] as {
      items?: Array<{ id: string; offsetX?: number }>;
    };

    expect(photoModeTransformResolver).toHaveBeenCalled();
    expect(lastPhotoLayerCall.items?.[0]).toEqual(expect.objectContaining({
      id: 'fish-main',
      offsetX: 12
    }));
  });
});
