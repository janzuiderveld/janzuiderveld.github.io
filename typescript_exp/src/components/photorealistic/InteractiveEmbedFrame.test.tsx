// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InteractiveEmbedFrame from './InteractiveEmbedFrame';

describe('InteractiveEmbedFrame', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('preserves an explicitly muted Vimeo autoplay embed and primes muted playback when visible', () => {
    render(
      <InteractiveEmbedFrame
        src="https://player.vimeo.com/video/1153081771?muted=1&controls=1"
        label="Fish video"
        style={{ width: 320, height: 180 }}
        isVisible={true}
        onForwardWheel={() => {}}
      />
    );

    const iframe = screen.getAllByTitle('Fish video').at(-1) as HTMLIFrameElement | undefined;
    expect(iframe).toBeDefined();
    const src = iframe?.getAttribute('src');
    expect(src).not.toBeNull();

    const params = new URL(src ?? '', 'https://player.vimeo.com').searchParams;
    expect(params.get('autoplay')).toBe('1');
    expect(params.get('muted')).toBe('1');
    expect(params.get('playsinline')).toBe('1');

    const postMessageSpy = vi.fn();
    Object.defineProperty(iframe, 'contentWindow', {
      configurable: true,
      value: {
        postMessage: postMessageSpy
      }
    });

    fireEvent.load(iframe);
    vi.runAllTimers();

    expect(postMessageSpy).toHaveBeenCalledWith({ method: 'setMuted', value: true }, 'https://player.vimeo.com');
    expect(postMessageSpy).toHaveBeenCalledWith({ method: 'setVolume', value: 0 }, 'https://player.vimeo.com');
    expect(postMessageSpy).toHaveBeenCalledWith({ method: 'play' }, 'https://player.vimeo.com');
  });

  it('defaults Vimeo embeds without an explicit mute choice to autoplay with sound', () => {
    render(
      <InteractiveEmbedFrame
        src="https://player.vimeo.com/video/1153081771?controls=1"
        label="Fish video"
        style={{ width: 320, height: 180 }}
        isVisible={true}
        onForwardWheel={() => {}}
      />
    );

    const iframe = screen.getAllByTitle('Fish video').at(-1) as HTMLIFrameElement | undefined;
    expect(iframe).toBeDefined();
    const src = iframe?.getAttribute('src');
    expect(src).not.toBeNull();

    const params = new URL(src ?? '', 'https://player.vimeo.com').searchParams;
    expect(params.get('autoplay')).toBe('1');
    expect(params.get('muted')).toBe('0');
    expect(params.get('playsinline')).toBe('1');
  });

  const origin = 'https://player.vimeo.com';
  const renderEmbed = (props: { isActive: boolean; startsFirst: boolean }) => {
    const onPlay = vi.fn();
    const frame = (isActive: boolean) => (
      <InteractiveEmbedFrame
        src="https://player.vimeo.com/video/1?controls=1" label="Vimeo film" style={{}} isVisible={true}
        onForwardWheel={() => {}} {...props} isActive={isActive} onPlay={onPlay}
      />
    );
    const view = render(frame(props.isActive));
    const iframe = screen.getByTitle('Vimeo film') as HTMLIFrameElement;
    const post = vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(() => {});
    const tell = (event: string, from = origin) => act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ event }), origin: from, source: iframe.contentWindow }));
    });
    return { onPlay, iframe, post, tell, setActive: (isActive: boolean) => view.rerender(frame(isActive)) };
  };

  it('does not start a film that is not the first on the page', () => {
    const { iframe, post } = renderEmbed({ isActive: false, startsFirst: false });
    expect(new URL(iframe.src).searchParams.get('autoplay')).toBe('0');
    fireEvent.load(iframe);
    vi.runAllTimers();
    expect(post).not.toHaveBeenCalledWith({ method: 'play' }, origin);
  });

  it('reports when the visitor starts it and pauses when another film takes over', () => {
    const { onPlay, post, tell, setActive } = renderEmbed({ isActive: false, startsFirst: false });
    tell('ready');
    expect(post).toHaveBeenCalledWith({ method: 'addEventListener', value: 'play' }, origin);
    fireEvent.click(screen.getByLabelText('Interact with Vimeo film'));
    tell('play', 'https://example.com');
    expect(onPlay).not.toHaveBeenCalled();
    tell('play');
    expect(onPlay).toHaveBeenCalledTimes(1);

    setActive(true);
    post.mockClear();
    setActive(false);
    expect(post).toHaveBeenCalledWith({ method: 'pause' }, origin);
  });

  it('stops a film that loads late and starts by itself after the visitor chose another', () => {
    const { onPlay, post, tell, setActive } = renderEmbed({ isActive: true, startsFirst: true });
    setActive(false);
    post.mockClear();
    tell('play');
    expect(onPlay).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledWith({ method: 'pause' }, origin);
    vi.runAllTimers();
    expect(post).not.toHaveBeenCalledWith({ method: 'play' }, origin);
  });
});
