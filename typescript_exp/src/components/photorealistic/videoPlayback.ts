const VIMEO_EMBED_ORIGIN = 'https://player.vimeo.com';

type VimeoPlaybackCommand =
  | { method: 'setMuted'; value: boolean }
  | { method: 'setVolume'; value: number }
  | { method: 'play' }
  | { method: 'pause' }
  | { method: 'addEventListener'; value: 'play' };

const parseVideoUrl = (src: string) => {
  try {
    return new URL(src, VIMEO_EMBED_ORIGIN);
  } catch {
    return null;
  }
};

export const isVimeoEmbedSrc = (src: string) => {
  const url = parseVideoUrl(src);
  return url?.origin === VIMEO_EMBED_ORIGIN && /^\/video\/\d+/.test(url.pathname);
};

const getNormalizedVimeoUrl = (src: string, startsFirst = true) => {
  if (!isVimeoEmbedSrc(src)) {
    return null;
  }

  const url = parseVideoUrl(src);
  if (!url) {
    return null;
  }

  url.searchParams.set('autoplay', startsFirst ? '1' : '0');
  if (!url.searchParams.has('muted')) {
    url.searchParams.set('muted', '0');
  }
  url.searchParams.set('playsinline', '1');
  if (!url.searchParams.has('autopause')) {
    url.searchParams.set('autopause', '0');
  }

  return url;
};

export const normalizePhotoVideoEmbedSrc = (src: string, startsFirst = true) => {
  const url = getNormalizedVimeoUrl(src, startsFirst);
  if (!url) {
    return src;
  }

  return url.toString();
};

const getVimeoPlaybackCommands = (src: string): VimeoPlaybackCommand[] => {
  const url = getNormalizedVimeoUrl(src);
  const shouldMute = url?.searchParams.get('muted') === '1';

  return [
    { method: 'setMuted', value: shouldMute },
    { method: 'setVolume', value: shouldMute ? 0 : 1 },
    { method: 'play' }
  ];
};

const sendVimeoCommand = (iframe: HTMLIFrameElement, command: VimeoPlaybackCommand) => {
  if (isVimeoEmbedSrc(iframe.src)) {
    iframe.contentWindow?.postMessage(command, VIMEO_EMBED_ORIGIN);
  }
};

export const pausePhotoVideoEmbed = (iframe: HTMLIFrameElement) => sendVimeoCommand(iframe, { method: 'pause' });

// Calls back whenever the embedded player starts, by itself or by the visitor.
export const watchPhotoVideoEmbedPlay = (iframe: HTMLIFrameElement, onPlay: () => void) => {
  const subscribe = () => sendVimeoCommand(iframe, { method: 'addEventListener', value: 'play' });
  const handleMessage = (message: MessageEvent) => {
    if (message.origin !== VIMEO_EMBED_ORIGIN || message.source !== iframe.contentWindow) {
      return;
    }
    let event: unknown;
    try {
      event = (typeof message.data === 'string' ? JSON.parse(message.data) : message.data)?.event;
    } catch {
      return;
    }
    // The player ignores a subscription sent before it is ready.
    if (event === 'ready') subscribe();
    if (event === 'play') onPlay();
  };
  window.addEventListener('message', handleMessage);
  subscribe();
  return () => window.removeEventListener('message', handleMessage);
};

export const primePhotoVideoEmbedPlayback = (iframe: HTMLIFrameElement) => {
  const src = iframe.getAttribute('src') ?? iframe.src;
  if (!src || !isVimeoEmbedSrc(src)) {
    return () => {};
  }

  const playbackCommands = getVimeoPlaybackCommands(src);
  const timeouts = [0, 120, 360, 900].map(delay => window.setTimeout(() => {
    const target = iframe.contentWindow;
    if (!target) {
      return;
    }

    playbackCommands.forEach(command => {
      target.postMessage(command, VIMEO_EMBED_ORIGIN);
    });
  }, delay));

  return () => {
    timeouts.forEach(timeout => window.clearTimeout(timeout));
  };
};
