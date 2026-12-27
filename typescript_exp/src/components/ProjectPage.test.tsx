import { act, cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import productionLines from '../assets/production-lines.json';
import { getCurrentCharMetrics } from './ascii-art2/constants';
import ProjectPage from './ProjectPage';
import { PhotorealisticLayout } from './photorealistic/PhotorealisticLayer';
import { renderTextString } from './ascii-art2/ASCII_text_renderer';
import type { TextContentItem } from './ascii-art2/types';

const photoModeSceneSpy = vi.fn();

vi.mock('./photorealistic/PhotoModeScene', () => ({
  default: (props: unknown) => {
    photoModeSceneSpy(props);
    return <div data-testid="photo-mode-scene" />;
  }
}));

describe('ProjectPage photo entry targets', () => {
  afterEach(() => {
    cleanup();
    photoModeSceneSpy.mockReset();
    vi.unstubAllGlobals();
  });

  it.each([390, 430, 820])('gives touch titles side margins and wraps Audio below Personal at %i px', async width => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    render(<MemoryRouter><ProjectPage title="Personal Audio Guide" displayTitle="PERSONAL AUDIO GUIDE"
      titleFontName="ascii" text="Body" asciiArt="@@" photo={{src:'/photo.png',alt:'Guide'}}
      align={{offsetX:0,offsetY:0,scaleX:1,scaleY:1}} /></MemoryRouter>);
    await waitFor(() => expect(photoModeSceneSpy).toHaveBeenCalled());
    const items = photoModeSceneSpy.mock.calls.at(-1)![0].textContent as TextContentItem[];
    expect(items.find(item=>item.name==='back')!.text).toBe('[[<<<]](/)');
    const title = items.find(item=>item.name==='title')!;
    const cellWidth = width < 760 ? 5.4 : 7.8;
    const cols = Math.ceil(width / cellWidth);
    const maxWidth = Math.floor(cols * (title.maxWidthPercent ?? 100) / 100);
    const lines = renderTextString(title.text, 'ascii', {maxWidth, respectLineBreaks:true}).split('\n');
    const personal = renderTextString('PERSONAL', 'ascii').split('\n');
    expect(lines.slice(0, personal.length).map(l=>l.trimEnd())).toEqual(personal.map(l=>l.trimEnd()));
    expect(Math.max(...lines.map(l=>l.length))*cellWidth).toBeLessThanOrEqual(width-40);
  });

  it('preserves the full title width for mouse-driven desktop layouts', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    render(<MemoryRouter><ProjectPage title="Coffee Machine" text="Body" asciiArt="@@"
      photo={{src:'/photo.png',alt:'Coffee'}} align={{offsetX:0,offsetY:0,scaleX:1,scaleY:1}} /></MemoryRouter>);
    await waitFor(() => expect(photoModeSceneSpy).toHaveBeenCalled());
    const title = (photoModeSceneSpy.mock.calls.at(-1)![0].textContent as TextContentItem[]).find(i=>i.name==='title')!;
    expect(title.maxWidthPercent ?? 100).toBe(100);
  });

  it.each(['modern', 'legacy'])('updates title width when the %s media query changes and removes its listener', async api => {
    let listener: (() => void) | undefined;
    const add = vi.fn((...args: unknown[]) => { listener = args.at(-1) as () => void; });
    const remove = vi.fn();
    const query = api === 'modern'
      ? { matches: false, addEventListener: add, removeEventListener: remove }
      : { matches: false, addListener: add, removeListener: remove };
    vi.stubGlobal('matchMedia', () => query);
    const { unmount } = render(<MemoryRouter><ProjectPage title="Coffee Machine" text="Body" asciiArt="@@"
      photo={{src:'/photo.png',alt:'Coffee'}} align={{offsetX:0,offsetY:0,scaleX:1,scaleY:1}} /></MemoryRouter>);
    const getTitle = () => (photoModeSceneSpy.mock.calls.at(-1)![0].textContent as TextContentItem[]).find(i => i.name === 'title')!;
    await waitFor(() => expect(getTitle().maxWidthPercent ?? 100).toBe(100));
    act(() => { query.matches = true; listener!(); });
    await waitFor(() => expect(getTitle().maxWidthPercent).toBe(88));
    unmount();
    expect(remove).toHaveBeenCalledWith(...(api === 'modern' ? ['change', listener] : [listener]));
  });

  it.each([
    ['gives a listed work a blob with its size, needs and the studio address', 'Coffee Machine', '/coffee',
      `${productionLines.works['Coffee Machine']}\n\nProduction sheet on request: [[studio@warana.xyz]](mailto:studio@warana.xyz)`],
    ['gives other works no such blob', 'Shedrick', '/shedrick', undefined],
    ['leaves it out of PDF exports', 'Coffee Machine', '/coffee?pdf=1', undefined]
  ])('%s', async (_, title, address, expected) => {
    render(<MemoryRouter initialEntries={[address]}><ProjectPage title={title} text={'Body copy.\n'} asciiArt="@@"
      photo={{src:'/photo.png',alt:title}} align={{offsetX:0,offsetY:0,scaleX:1,scaleY:1}} /></MemoryRouter>);
    await waitFor(() => expect(photoModeSceneSpy).toHaveBeenCalled());
    const items = photoModeSceneSpy.mock.calls.at(-1)![0].textContent as TextContentItem[];
    expect(items.find(item => item.name === 'production')?.text).toBe(expected);
    expect(items.find(item => item.name === 'text')!.text).toBe('Body copy.\n');
  });

  it('keeps photo entry bound to the hero target instead of the title text', async () => {
    render(
      <MemoryRouter initialEntries={['/coffee']}>
        <ProjectPage
          title="Coffee Machine"
          text="Body copy"
          asciiArt={'@@@\n@@@'}
          photo={{ src: '/photo.png', alt: 'Coffee Machine placeholder' }}
          align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(photoModeSceneSpy).toHaveBeenCalled();
    });
    const lastCall = photoModeSceneSpy.mock.calls.at(-1)?.[0] as { asciiClickTargets?: string[] };
    expect(lastCall.asciiClickTargets).toEqual(['hero']);
    const items = photoModeSceneSpy.mock.calls.at(-1)![0].textContent as TextContentItem[];
    expect(items.find(item => item.name === 'back')!.text).toBe('[[<<<]](/)');
  });

  it('forwards custom supplemental photo items and layout augmentation to the shared photo scene', async () => {
    const customLayoutAugmenter = vi.fn((layout: PhotorealisticLayout) => ({
      rawBounds: {
        ...layout.rawBounds,
        detail: {
          minX: 0,
          maxX: 5,
          minY: 10,
          maxY: 15,
          fixed: false
        }
      },
      paddedBounds: layout.paddedBounds
    }));

    render(
      <MemoryRouter initialEntries={['/camera']}>
        <ProjectPage
          title="Life on _"
          titleFontName="ascii"
          text="Body copy"
          asciiArt={'@@@\n@@@'}
          photo={{ src: '/photo.png', alt: 'Camera installation' }}
          align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
          extraPhotoItems={[{
            id: 'detail-image',
            anchorName: 'detail',
            lowSrc: '/detail-low.png',
            highSrc: '/detail-high.png',
            alt: 'Detail'
          }]}
          photoLayoutAugmenter={customLayoutAugmenter}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(photoModeSceneSpy).toHaveBeenCalled();
    });
    const lastCall = photoModeSceneSpy.mock.calls.at(-1)?.[0] as {
      photoItems?: Array<{ id: string }>;
      layoutAugmenter?: (layout: PhotorealisticLayout) => PhotorealisticLayout;
    };

    expect(lastCall.photoItems?.map(item => item.id)).toEqual([
      'Life on _-main',
      'detail-image'
    ]);
    expect(lastCall.layoutAugmenter).toEqual(expect.any(Function));

    const baseLayout: PhotorealisticLayout = {
      rawBounds: {
        hero: {
          minX: 10,
          maxX: 20,
          minY: 30,
          maxY: 40,
          fixed: false
        }
      },
      paddedBounds: {}
    };

    const augmentedLayout = lastCall.layoutAugmenter?.(baseLayout);

    expect(customLayoutAugmenter).toHaveBeenCalledWith(baseLayout);
    expect(augmentedLayout?.rawBounds.detail).toEqual({
      minX: 0,
      maxX: 5,
      minY: 10,
      maxY: 15,
      fixed: false
    });
  });

  it('gives films and extra photos the edges of the object in the main picture', async () => {
    const layoutFor = async (width: number) => {
      vi.stubGlobal('innerWidth', width);
      photoModeSceneSpy.mockClear();
      const { unmount } = render(
        <MemoryRouter initialEntries={['/copy']}>
          <ProjectPage
            title="Copy Machine" text="Body copy" asciiArt={'@@@'}
            photo={{ src: '/photo.png', alt: 'Copy', subject: { size: [100, 100], left: 0.2, right: 0.7, top: 0, bottom: 1 } }}
            align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
            photoObjectFit="fill"
            photoVideos={[{ kind: 'file', videoSrc: '/film.mp4', alt: 'Film', position: 'above', heightRatio: 9 / 16 }]}
            photoImages={[{ src: '/extra.png', alt: 'Extra', position: 'below', heightRatio: 1.5, gap: 2 }]}
          />
        </MemoryRouter>
      );
      await waitFor(() => expect(photoModeSceneSpy).toHaveBeenCalled());
      const { layoutAugmenter } = photoModeSceneSpy.mock.calls.at(-1)![0] as {
        layoutAugmenter: (layout: PhotorealisticLayout) => PhotorealisticLayout;
      };
      unmount();
      return layoutAugmenter;
    };
    // A square frame in pixels, so the object spans exactly 20 to 70 percent of it.
    const { charWidth, charHeight } = getCurrentCharMetrics();
    const rows = 40;
    const columns = rows * charHeight / charWidth;
    const hero = { minX: 10, maxX: 10 + columns - 1, minY: 100, maxY: 100 + rows - 1, fixed: false };
    const layout = { rawBounds: { hero }, paddedBounds: { hero } };

    const { rawBounds, paddedBounds } = (await layoutFor(4000))(layout);
    expect(rawBounds.hero).toBe(hero);
    for (const name of ['hero-video-0', 'hero-video-image-0']) {
      expect(rawBounds[name].minX).toBeCloseTo(10 + columns * 0.2);
      expect(rawBounds[name].maxX + 1).toBeCloseTo(10 + columns * 0.7);
      expect(paddedBounds[name]).toEqual(rawBounds[name]);
    }
    expect(rawBounds['hero-video-0'].maxY).toBeLessThan(hero.minY - 6);
    expect(rawBounds['hero-video-image-0'].minY).toBe(142);

    const text = { minX: 5, maxX: 4 + columns, minY: 20, maxY: 60, fixed: false };
    const beside = (await layoutFor(4000))({ ...layout, rawBounds: { hero, text } }).rawBounds;
    for (const name of ['hero-video-0', 'hero-video-image-0']) {
      expect(beside[name]).toMatchObject({ minX: text.minX, maxX: text.maxX });
    }

    const phone = (30 * charWidth);
    const narrow = (await layoutFor(phone))(layout).rawBounds['hero-video-0'];
    expect(narrow.maxX + 1).toBeCloseTo(30);
    vi.unstubAllGlobals();
  });

  it('forwards main photo crop insets to the shared photo scene', async () => {
    render(
      <MemoryRouter initialEntries={['/fish']}>
        <ProjectPage
          title="This is not a fish"
          text="Body copy"
          asciiArt={'@@@\n@@@'}
          photo={{
            src: '/photo.png',
            alt: 'Fish placeholder',
            contentInsets: {
              top: 0.125,
              right: 0,
              bottom: 0,
              left: 0
            }
          }}
          align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(photoModeSceneSpy).toHaveBeenCalled();
    });
    const lastCall = photoModeSceneSpy.mock.calls.at(-1)?.[0] as {
      photoItems?: Array<{ id: string; contentInsets?: { top: number; right: number; bottom: number; left: number } }>;
    };

    expect(lastCall.photoItems?.[0]).toEqual(expect.objectContaining({
      id: 'This is not a fish-main',
      contentInsets: {
        top: 0.125,
        right: 0,
        bottom: 0,
        left: 0
      }
    }));
  });

  it('forwards photo-mode transform resolvers to the shared photo scene', async () => {
    const photoModeTransformResolver = vi.fn(() => ({ offsetX: 12 }));

    render(
      <MemoryRouter initialEntries={['/fish']}>
        <ProjectPage
          title="This is not a fish"
          text="Body copy"
          asciiArt={'@@@\n@@@'}
          photo={{ src: '/photo.png', alt: 'Fish placeholder' }}
          align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
          photoModeTransformResolver={photoModeTransformResolver}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(photoModeSceneSpy).toHaveBeenCalled();
    });
    const lastCall = photoModeSceneSpy.mock.calls.at(-1)?.[0] as {
      photoModeTransformResolver?: unknown;
    };

    expect(lastCall.photoModeTransformResolver).toBe(photoModeTransformResolver);
  });

  it('switches to static export mode for pdf routes', async () => {
    render(
      <MemoryRouter initialEntries={['/fish?pdf=1']}>
        <ProjectPage
          title="This is not a fish"
          text="Body copy"
          asciiArt={'@@@\n@@@'}
          photo={{ src: '/photo.png', alt: 'Fish placeholder' }}
          align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(photoModeSceneSpy).toHaveBeenCalled();
    });

    const lastCall = photoModeSceneSpy.mock.calls.at(-1)?.[0] as {
      textContent?: Array<{ name?: string }>;
      disableLinks?: boolean;
      alwaysVisiblePhotoItemIds?: string[];
      exportMetadataKey?: string;
      exportPrimaryPhotoItemId?: string;
      exportBackgroundOnly?: boolean;
      asciiClickTargets?: string[];
    };

    expect(lastCall.textContent?.map(item => item.name)).toEqual([
      'title',
      'text'
    ]);
    expect(lastCall.disableLinks).toBe(true);
    expect(lastCall.alwaysVisiblePhotoItemIds).toEqual([]);
    expect(lastCall.exportMetadataKey).toBe('This is not a fish');
    expect(lastCall.exportPrimaryPhotoItemId).toBe('This is not a fish-main');
    expect(lastCall.exportBackgroundOnly).toBe(false);
    expect(lastCall.asciiClickTargets).toEqual([]);
  });

  it('hides inline photo links in pdf export mode', async () => {
    render(
      <MemoryRouter initialEntries={['/guide?pdf=1']}>
        <ProjectPage
          title="Personal Audio Guide"
          text="Body copy"
          asciiArt={'@@@\n@@@'}
          photo={{ src: '/photo.png', alt: 'Guide placeholder' }}
          align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
          titleCalloutText="Call us"
          inlinePhotoLinkLabel="Video & Photos"
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(photoModeSceneSpy).toHaveBeenCalled();
    });

    const lastCall = photoModeSceneSpy.mock.calls.at(-1)?.[0] as {
      textContent?: Array<{ name?: string }>;
    };

    expect(lastCall.textContent?.map(item => item.name)).toEqual([
      'title',
      'title-callout',
      'text'
    ]);
  });

  it('can switch the shared scene into ascii-background-only export mode', async () => {
    render(
      <MemoryRouter initialEntries={['/fish?pdf=1&pdfbg=1']}>
        <ProjectPage
          title="This is not a fish"
          text="Body copy"
          asciiArt={'@@@\n@@@'}
          photo={{ src: '/photo.png', alt: 'Fish placeholder' }}
          align={{ offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(photoModeSceneSpy).toHaveBeenCalled();
    });

    const lastCall = photoModeSceneSpy.mock.calls.at(-1)?.[0] as {
      alwaysVisiblePhotoItemIds?: string[];
      exportPrimaryPhotoItemId?: string;
      exportBackgroundOnly?: boolean;
      asciiClickTargets?: string[];
    };

    expect(lastCall.alwaysVisiblePhotoItemIds).toEqual([]);
    expect(lastCall.exportPrimaryPhotoItemId).toBe('This is not a fish-main');
    expect(lastCall.exportBackgroundOnly).toBe(true);
    expect(lastCall.asciiClickTargets).toEqual([]);
  });
});
