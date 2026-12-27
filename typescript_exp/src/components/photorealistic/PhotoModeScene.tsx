import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import AsciiArtGenerator from '../ascii-art2/AsciiArtGenerator';
import { forwardTouchToScroll } from '../ascii-art2/hooks/useScrolling';
import { AsciiLayoutInfo, TextContentItem } from '../ascii-art2/types';
import { CHAR_HEIGHT, getCurrentCharMetrics } from '../ascii-art2/constants';
import PhotorealisticLayer, {
  PhotoLayerItem,
  PhotoPixelRect,
  PhotorealisticLayout,
  resolvePhotoItemPixelRect
} from './PhotorealisticLayer';
import PhotoHoverWindow, { getPhotoHoverRadiusPx } from './PhotoHoverWindow';
import InteractiveEmbedFrame from './InteractiveEmbedFrame';
import { resolvePhotoItemAtPoint as resolvePhotoItemAtPointer } from './photoHitTest';
import { supportsHoverInteractions } from '../../utils/browserCapabilities';
import { getViewportSize } from '../../utils/viewport';

type PhotoState = 'ascii' | 'entering' | 'photo' | 'exiting';
type PhotoTransform = {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  stretchX: number;
  stretchY: number;
};

export type PhotoModeTransformResolver = (context: {
  defaultTransform: PhotoTransform;
  item: PhotoLayerItem;
  layout: PhotorealisticLayout;
  viewport: { width: number; height: number };
  metrics: ReturnType<typeof getCurrentCharMetrics>;
  photoState: PhotoState;
}) => Partial<PhotoTransform> | null | undefined;

type WhiteInRequest = {
  position: { x: number; y: number };
  token: number;
  startProgress?: number;
};

type PhotoVideoItem = Extract<PhotoLayerItem, { mediaType: 'video' }>;

type PhotoVideoFrameProps = {
  item: PhotoVideoItem;
  style: CSSProperties;
  isVisible: boolean;
  // Only one film plays at a time: the first one starts, and any film pauses
  // when it is no longer the active one.
  startsFirst: boolean;
  isActive: boolean;
  onPlay: () => void;
  onForwardWheel: (event: WheelEvent) => void;
};

type PhotoModeSceneProps = {
  textContent: TextContentItem[];
  photoItems: PhotoLayerItem[];
  asciiClickTargets: string[];
  maxScrollHeight?: number;
  disablePhotoMode?: boolean;
  autoEnterPhoto?: boolean;
  centerOnLoad?: boolean;
  centerOnEnter?: boolean | 'always';
  initialScrollTargetId?: string;
  initialScrollAlignment?: 'center' | 'start';
  initialScrollPaddingRows?: number;
  alignmentKey?: string;
  alignmentTargetId?: string;
  layoutAugmenter?: (layout: PhotorealisticLayout) => PhotorealisticLayout;
  photoModeTransformResolver?: PhotoModeTransformResolver;
  disableLinks?: boolean;
  alwaysVisiblePhotoItemIds?: string[];
  exportMetadataKey?: string;
  exportPrimaryPhotoItemId?: string;
  exportBackgroundOnly?: boolean;
};

const PHOTO_EXIT_FADE_DURATION = 1000;
const PHOTO_EXIT_WHITEIN_START = 0.45;
const PHOTO_ENTER_FADE_DURATION = PHOTO_EXIT_FADE_DURATION;
const ALIGNMENT_PHOTO_OPACITY = 0.5;

const normalizeAlignmentKey = (value: string) =>
  value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const isImagePhotoItem = (
  item: PhotoLayerItem
): item is Extract<PhotoLayerItem, { mediaType?: 'image' }> => item.mediaType !== 'video';

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const parseStoredTransform = (raw: string | null): PhotoTransform | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      !parsed
      || !isFiniteNumber(parsed.offsetX)
      || !isFiniteNumber(parsed.offsetY)
      || !isFiniteNumber(parsed.scaleX)
      || !isFiniteNumber(parsed.scaleY)
    ) {
      return null;
    }
    return {
      offsetX: parsed.offsetX,
      offsetY: parsed.offsetY,
      scaleX: parsed.scaleX,
      scaleY: parsed.scaleY,
      stretchX: isFiniteNumber(parsed.stretchX) ? parsed.stretchX : 1,
      stretchY: isFiniteNumber(parsed.stretchY) ? parsed.stretchY : 1
    };
  } catch {
    return null;
  }
};

const PhotoVideoFrame = ({ item, style, isVisible, startsFirst, isActive, onPlay, onForwardWheel }: PhotoVideoFrameProps) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const applyPlaybackPreferences = useCallback((node: HTMLVideoElement) => {
    if (item.kind !== 'file') {
      return;
    }
    const shouldMute = Boolean(item.muted);
    node.autoplay = Boolean(item.autoplay) && startsFirst;
    node.defaultMuted = shouldMute;
    node.muted = shouldMute;
    node.volume = shouldMute ? 0 : 1;
    if (shouldMute) {
      node.setAttribute('muted', '');
    } else {
      node.removeAttribute('muted');
    }
  }, [item, startsFirst]);
  const handleVideoRef = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node) {
      applyPlaybackPreferences(node);
    }
  }, [applyPlaybackPreferences]);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) {
      return;
    }
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onForwardWheel(event);
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', handleWheel);
    };
  }, [onForwardWheel]);

  // Removing a <video> does not end its download: Firefox kept fetching a large
  // file on the pages after it, ahead of their photos. Dropping the source does.
  const videoSrc = item.kind === 'file' ? item.videoSrc : null;
  useEffect(() => {
    const node = videoRef.current;
    if (!node || !videoSrc) {
      return;
    }
    // React sets the source once, so restore it if this effect runs again.
    if (node.getAttribute('src') !== videoSrc) {
      node.setAttribute('src', videoSrc);
    }
    return () => {
      node.pause();
      node.removeAttribute('src');
      node.load();
    };
  }, [videoSrc]);

  useEffect(() => {
    const node = videoRef.current;
    if (!node || item.kind !== 'file') {
      return;
    }

    const syncPlaybackPreferences = () => {
      applyPlaybackPreferences(node);
    };

    syncPlaybackPreferences();
    node.addEventListener('loadedmetadata', syncPlaybackPreferences);
    node.addEventListener('canplay', syncPlaybackPreferences);
    const syncFrame = window.requestAnimationFrame(syncPlaybackPreferences);
    const syncTimeout = window.setTimeout(syncPlaybackPreferences, 120);

    if (!isVisible) {
      node.pause();
      try {
        node.currentTime = 0;
      } catch {
        // Ignore currentTime resets before metadata is ready.
      }
      return () => {
        node.removeEventListener('loadedmetadata', syncPlaybackPreferences);
        node.removeEventListener('canplay', syncPlaybackPreferences);
        window.cancelAnimationFrame(syncFrame);
        window.clearTimeout(syncTimeout);
      };
    }

    try {
      node.currentTime = 0;
    } catch {
      // Ignore currentTime resets before metadata is ready.
    }

    if (startsFirst && isActiveRef.current) {
      const playResult = node.play();
      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(() => {});
      }
    }
    return () => {
      node.removeEventListener('loadedmetadata', syncPlaybackPreferences);
      node.removeEventListener('canplay', syncPlaybackPreferences);
      window.cancelAnimationFrame(syncFrame);
      window.clearTimeout(syncTimeout);
    };
  }, [applyPlaybackPreferences, isVisible, item.kind, startsFirst]);

  useEffect(() => {
    if (!isActive) {
      videoRef.current?.pause();
    }
  }, [isActive]);

  if (item.kind === 'embed') {
    return (
      <InteractiveEmbedFrame
        src={item.embedSrc}
        label={item.alt}
        style={style}
        isVisible={isVisible}
        startsFirst={startsFirst}
        isActive={isActive}
        onPlay={onPlay}
        onForwardWheel={onForwardWheel}
      />
    );
  }

  const background = (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: 'black'
      }}
    />
  );

  const controls = item.controls ?? true;
  const playsInline = item.playsInline ?? true;
  return (
    <div ref={frameRef} data-photo-video="true" style={style}>
      {background}
      <video
        ref={handleVideoRef}
        src={item.videoSrc}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: item.objectFit ?? 'cover'
        }}
        autoPlay={Boolean(item.autoplay) && startsFirst}
        onPlay={onPlay}
        loop={Boolean(item.loop)}
        muted={Boolean(item.muted)}
        onLoadedMetadata={() => {
          if (videoRef.current) {
            applyPlaybackPreferences(videoRef.current);
          }
        }}
        onCanPlay={() => {
          if (videoRef.current) {
            applyPlaybackPreferences(videoRef.current);
          }
        }}
        controls={controls}
        playsInline={playsInline}
        preload="metadata"
        poster={item.poster}
      />
    </div>
  );
};

const PhotoModeScene = ({
  textContent,
  photoItems,
  asciiClickTargets = [],
  maxScrollHeight,
  disablePhotoMode = false,
  autoEnterPhoto = false,
  centerOnLoad = false,
  centerOnEnter = false,
  initialScrollTargetId,
  initialScrollAlignment = 'center',
  initialScrollPaddingRows = 0,
  alignmentKey,
  alignmentTargetId,
  layoutAugmenter,
  photoModeTransformResolver,
  disableLinks = false,
  alwaysVisiblePhotoItemIds = [],
  exportMetadataKey,
  exportPrimaryPhotoItemId,
  exportBackgroundOnly = false
}: PhotoModeSceneProps) => {
  const photoModeEnabled = useMemo(() => {
    if (disablePhotoMode) {
      return false;
    }
    return true;
  }, [disablePhotoMode]);
  const asciiClickEntryEnabled = photoModeEnabled
    && !disableLinks
    && alwaysVisiblePhotoItemIds.length === 0;
  const hoverPreviewEnabled = photoModeEnabled
    && !disableLinks
    && alwaysVisiblePhotoItemIds.length === 0;
  const [scrollOffset, setScrollOffset] = useState(0);
  // The ASCII renderer floors its scroll to whole rows; its reveal must use the same position.
  const asciiScrollOffset = Math.floor(scrollOffset / CHAR_HEIGHT) * CHAR_HEIGHT;
  const [initialScrollOffset, setInitialScrollOffset] = useState<number | undefined>(undefined);
  const [scrollToOffset, setScrollToOffset] = useState<number | null>(null);
  const [initialScrollReady, setInitialScrollReady] = useState(!centerOnLoad);
  const [roomAboveOpen, setRoomAboveOpen] = useState(centerOnLoad);
  const [exitScrollOffset, setExitScrollOffset] = useState(0);
  const [viewportRevision, setViewportRevision] = useState(0);
  const [photoState, setPhotoState] = useState<PhotoState>('ascii');
  const [photoLayout, setPhotoLayout] = useState<PhotorealisticLayout>({
    rawBounds: {},
    paddedBounds: {}
  });
  const [showHighRes, setShowHighRes] = useState(false);
  const [chosenVideoId, setChosenVideoId] = useState<string | null>(null);
  const [photoOpacity, setPhotoOpacity] = useState(0);
  const [photoOpacityTransition, setPhotoOpacityTransition] = useState<string | undefined>(undefined);
  const [whiteInRequest, setWhiteInRequest] = useState<WhiteInRequest | undefined>(undefined);
  const [alignmentMode, setAlignmentMode] = useState(false);
  const [photoTransform, setPhotoTransform] = useState<PhotoTransform>(() => {
    const targetId = alignmentTargetId ?? photoItems.find(item => item.mediaType !== 'video')?.id ?? photoItems[0]?.id;
    const targetItem = targetId ? photoItems.find(item => item.id === targetId) : undefined;
    const baseItem = targetItem ?? photoItems.find(item => item.mediaType !== 'video') ?? photoItems[0];
    return {
      offsetX: baseItem?.offsetX ?? 0,
      offsetY: baseItem?.offsetY ?? 0,
      scaleX: baseItem?.scaleX ?? 1,
      scaleY: baseItem?.scaleY ?? 1,
      stretchX: baseItem?.stretchX ?? 1,
      stretchY: baseItem?.stretchY ?? 1
    };
  });
  const [localOverrideActive, setLocalOverrideActive] = useState(false);
  const [saveFlashMessage, setSaveFlashMessage] = useState<string | null>(null);
  const [hoveredPhotoItem, setHoveredPhotoItem] = useState<PhotoLayerItem | null>(null);
  const [hoverPreviewActive, setHoverPreviewActive] = useState(false);
  const photoStateRef = useRef(photoState);
  const alignmentModeRef = useRef(alignmentMode);
  const photoTransformRef = useRef(photoTransform);
  const exitTimeoutRef = useRef<number | null>(null);
  const enterTimeoutRef = useRef<number | null>(null);
  const enterFrameRef = useRef<number | null>(null);
  const enterStartedAtRef = useRef(0);
  const saveFlashTimeoutRef = useRef<number | null>(null);
  const photoHistoryPushedRef = useRef(false);
  const exitRequestedRef = useRef(false);
  const hoverCursorRef = useRef({ x: 0, y: 0 });
  const hoverTouchRef = useRef(false);
  const hoverTouchStartedAtRef = useRef(0);
  const hoverTargetRef = useRef<string | null>(null);
  const hoverFrameRef = useRef<number | null>(null);
  const hoverPointerActiveRef = useRef(false);
  const hoverItemsRef = useRef<PhotoLayerItem[]>([]);
  const hoverLayoutRef = useRef(photoLayout);
  const hoverScrollOffsetRef = useRef(scrollOffset);
  const initialScrollLockRef = useRef(false);
  const photoParamActiveRef = useRef(false);

  const getPhotoParam = useCallback(() => {
    if (typeof window === 'undefined') {
      return null;
    }
    return new URLSearchParams(window.location.search).get('photo');
  }, []);

  const hasPhotoParam = useCallback(() => {
    const value = (getPhotoParam() ?? '').toLowerCase();
    return value === '1' || value === 'true' || value === 'yes' || value === 'on';
  }, [getPhotoParam]);

  const stripPhotoParam = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (!params.has('photo')) {
      return;
    }
    params.delete('photo');
    const nextQuery = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`);
  }, []);
  const asciiContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    photoStateRef.current = photoState;
  }, [photoState]);

  useEffect(() => {
    alignmentModeRef.current = alignmentMode;
  }, [alignmentMode]);

  useEffect(() => {
    photoTransformRef.current = photoTransform;
  }, [photoTransform]);

  const resolvedAlignmentTargetId = useMemo(() => {
    if (alignmentTargetId) {
      return alignmentTargetId;
    }
    const firstImage = photoItems.find(item => item.mediaType !== 'video');
    return firstImage?.id ?? photoItems[0]?.id ?? null;
  }, [alignmentTargetId, photoItems]);

  const alignmentTargetItem = useMemo(() => {
    if (!resolvedAlignmentTargetId) {
      return photoItems[0];
    }
    return photoItems.find(item => item.id === resolvedAlignmentTargetId);
  }, [photoItems, resolvedAlignmentTargetId]);

  const defaultTransform = useMemo<PhotoTransform>(() => {
    const baseItem = alignmentTargetItem ?? photoItems.find(item => item.mediaType !== 'video') ?? photoItems[0];
    return {
      offsetX: baseItem?.offsetX ?? 0,
      offsetY: baseItem?.offsetY ?? 0,
      scaleX: baseItem?.scaleX ?? 1,
      scaleY: baseItem?.scaleY ?? 1,
      stretchX: baseItem?.stretchX ?? 1,
      stretchY: baseItem?.stretchY ?? 1
    };
  }, [alignmentTargetItem, photoItems]);

  const resolvedAlignmentKey = useMemo(() => {
    if (alignmentKey) {
      return normalizeAlignmentKey(alignmentKey);
    }
    if (resolvedAlignmentTargetId) {
      return normalizeAlignmentKey(resolvedAlignmentTargetId);
    }
    if (typeof window !== 'undefined') {
      return normalizeAlignmentKey(window.location.pathname);
    }
    return null;
  }, [alignmentKey, resolvedAlignmentTargetId]);

  const alignmentStorageKey = useMemo(
    () => (resolvedAlignmentKey ? `photo-align:${resolvedAlignmentKey}` : null),
    [resolvedAlignmentKey]
  );

  useEffect(() => {
    if (!alignmentStorageKey) {
      setPhotoTransform(defaultTransform);
      setLocalOverrideActive(false);
      return;
    }

    const stored = parseStoredTransform(window.localStorage.getItem(alignmentStorageKey));
    if (stored) {
      setLocalOverrideActive(true);
      setPhotoTransform(stored);
    } else {
      setLocalOverrideActive(false);
      setPhotoTransform(defaultTransform);
    }
  }, [alignmentStorageKey, defaultTransform]);

  const mergedPhotoLayout = useMemo(() => {
    if (!layoutAugmenter) {
      return photoLayout;
    }
    return layoutAugmenter(photoLayout);
  }, [layoutAugmenter, photoLayout]);

  const effectivePhotoTransform = useMemo<PhotoTransform>(() => {
    if (photoState === 'ascii' || !photoModeTransformResolver || !resolvedAlignmentTargetId || typeof window === 'undefined') {
      return photoTransform;
    }

    const targetItem = photoItems.find(item => item.id === resolvedAlignmentTargetId);
    if (!targetItem) {
      return photoTransform;
    }

    const viewport = getViewportSize();
    const override = photoModeTransformResolver({
      defaultTransform: photoTransform,
      item: targetItem,
      layout: mergedPhotoLayout,
      viewport,
      metrics: getCurrentCharMetrics(),
      photoState
    });

    if (!override) {
      return photoTransform;
    }

    return {
      ...photoTransform,
      ...override
    };
  }, [
    mergedPhotoLayout,
    photoItems,
    photoModeTransformResolver,
    photoState,
    photoTransform,
    resolvedAlignmentTargetId,
    viewportRevision
  ]);

  const alignedPhotoItems = useMemo<PhotoLayerItem[]>(() => {
    if (!resolvedAlignmentTargetId) {
      return photoItems;
    }
    return photoItems.map(item => {
      if (item.id !== resolvedAlignmentTargetId) {
        return item;
      }
      return {
        ...item,
        offsetX: effectivePhotoTransform.offsetX,
        offsetY: effectivePhotoTransform.offsetY,
        scaleX: effectivePhotoTransform.scaleX,
        scaleY: effectivePhotoTransform.scaleY,
        stretchX: effectivePhotoTransform.stretchX,
        stretchY: effectivePhotoTransform.stretchY
      };
    });
  }, [
    effectivePhotoTransform.offsetX,
    effectivePhotoTransform.offsetY,
    effectivePhotoTransform.scaleX,
    effectivePhotoTransform.scaleY,
    effectivePhotoTransform.stretchX,
    effectivePhotoTransform.stretchY,
    photoItems,
    resolvedAlignmentTargetId
  ]);

  const hoverPreviewItems = useMemo(
    () => {
      if (!hoverPreviewEnabled || !resolvedAlignmentTargetId) {
        return [];
      }
      return alignedPhotoItems.filter(
        item => item.mediaType !== 'video' && item.id === resolvedAlignmentTargetId
      );
    },
    [alignedPhotoItems, hoverPreviewEnabled, resolvedAlignmentTargetId]
  );
  const photoImageItems = useMemo(
    () => alignedPhotoItems.filter(isImagePhotoItem),
    [alignedPhotoItems]
  );
  const primaryExportPhotoItem = useMemo(
    () => {
      if (photoImageItems.length === 0) {
        return null;
      }
      if (!exportPrimaryPhotoItemId) {
        return photoImageItems[0];
      }
      return photoImageItems.find(item => item.id === exportPrimaryPhotoItemId) ?? null;
    },
    [exportPrimaryPhotoItemId, photoImageItems]
  );
  const alwaysVisiblePhotoItems = useMemo(
    () => {
      if (exportBackgroundOnly || alwaysVisiblePhotoItemIds.length === 0) {
        return [];
      }
      const itemIds = new Set(alwaysVisiblePhotoItemIds);
      return photoImageItems.filter(item => itemIds.has(item.id));
    },
    [alwaysVisiblePhotoItemIds, exportBackgroundOnly, photoImageItems]
  );
  const photoVideoItems = useMemo(
    () => alignedPhotoItems.filter(item => item.mediaType === 'video') as PhotoVideoItem[],
    [alignedPhotoItems]
  );

  useEffect(() => {
    hoverItemsRef.current = hoverPreviewItems;
  }, [hoverPreviewItems]);

  // Media as wide as the text can be too tall for the space above the picture.
  // The photo view then scrolls that much further up; the ASCII page does not.
  const rowsAbove = useMemo(() => {
    const top = Math.min(...photoItems.map(({ anchorName }) => mergedPhotoLayout.rawBounds[anchorName]?.minY ?? Infinity));
    return Math.max(0, Math.ceil(Math.max(0, initialScrollPaddingRows) - top));
  }, [initialScrollPaddingRows, mergedPhotoLayout.rawBounds, photoItems]);

  const computeTargetScrollOffset = useCallback(() => {
    if (!initialScrollTargetId) {
      return null;
    }
    const bounds = mergedPhotoLayout.rawBounds[initialScrollTargetId];
    const { charHeight } = getCurrentCharMetrics();
    if (!bounds || !charHeight || !window.innerHeight) {
      return null;
    }
    const safePaddingRows = Number.isFinite(initialScrollPaddingRows) ? Math.max(0, initialScrollPaddingRows) : 0;
    const desiredScrollRows = initialScrollAlignment === 'start'
      ? Math.max(-rowsAbove, bounds.minY - safePaddingRows)
      : Math.max(-rowsAbove, ((bounds.minY + bounds.maxY) / 2) - (window.innerHeight / charHeight) / 2);
    return desiredScrollRows * charHeight;
  }, [initialScrollAlignment, initialScrollPaddingRows, initialScrollTargetId, mergedPhotoLayout.rawBounds, rowsAbove]);

  const maybeCenterScroll = useCallback((force: boolean) => {
    if (!initialScrollTargetId) {
      return false;
    }
    const bounds = mergedPhotoLayout.rawBounds[initialScrollTargetId];
    const { charHeight } = getCurrentCharMetrics();
    if (!bounds || !charHeight || !window.innerHeight) {
      return false;
    }
    const targetOffset = computeTargetScrollOffset();
    if (targetOffset == null) {
      return false;
    }
    if (!force) {
      const topPx = bounds.minY * charHeight - scrollOffset;
      const bottomPx = (bounds.maxY + 1) * charHeight - scrollOffset;
      const paddingPx = initialScrollAlignment === 'start'
        ? Math.max(0, initialScrollPaddingRows) * charHeight
        : 0;
      if (topPx >= paddingPx && bottomPx <= window.innerHeight) {
        return false;
      }
    }
    if (Math.abs(targetOffset - scrollOffset) < 0.5) return false;
    setScrollToOffset(targetOffset);
    return true;
  }, [
    computeTargetScrollOffset,
    initialScrollAlignment,
    initialScrollPaddingRows,
    initialScrollTargetId,
    mergedPhotoLayout.rawBounds,
    scrollOffset
  ]);

  useEffect(() => {
    if (!centerOnLoad) {
      setInitialScrollOffset(undefined);
      setInitialScrollReady(true);
      initialScrollLockRef.current = false;
      return;
    }
    if (initialScrollLockRef.current || !initialScrollTargetId) {
      return;
    }
    const nextOffset = computeTargetScrollOffset();
    if (nextOffset == null) {
      return;
    }
    setInitialScrollOffset(nextOffset);
    setScrollToOffset(nextOffset);
    setInitialScrollReady(true);
    initialScrollLockRef.current = true;
  }, [centerOnLoad, computeTargetScrollOffset, initialScrollTargetId]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleViewportResize = () => {
      setViewportRevision(previous => previous + 1);
    };

    window.addEventListener('resize', handleViewportResize);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', handleViewportResize);

    return () => {
      window.removeEventListener('resize', handleViewportResize);
      visualViewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  useEffect(() => {
    if (viewportRevision === 0) {
      return;
    }
    if (!initialScrollTargetId) {
      return;
    }
    if (photoState !== 'photo' && photoState !== 'entering') {
      return;
    }

    maybeCenterScroll(true);
  }, [initialScrollTargetId, maybeCenterScroll, photoState, viewportRevision]);

  const maxPhotoScrollHeight = useMemo(() => {
    const bounds = mergedPhotoLayout.rawBounds;
    // The photo view ends below its lowest photo. On the ASCII page text can stand under the picture.
    const boundValues = roomAboveOpen
      ? photoItems.map(({ anchorName }) => bounds[anchorName]).filter(Boolean)
      : Object.values(bounds);
    if (!boundValues.length) {
      return undefined;
    }

    let maxY = 0;
    boundValues.forEach(value => {
      if (!value.fixed) {
        maxY = Math.max(maxY, value.maxY);
      }
    });

    return (maxY + 1) * CHAR_HEIGHT;
  }, [mergedPhotoLayout.rawBounds, photoItems, roomAboveOpen]);

  useEffect(() => {
    hoverLayoutRef.current = mergedPhotoLayout;
  }, [mergedPhotoLayout]);

  useEffect(() => {
    hoverScrollOffsetRef.current = asciiScrollOffset;
  }, [asciiScrollOffset]);

  const forwardPhotoTouch = useCallback((event: TouchEvent) => {
    forwardTouchToScroll(asciiContainerRef.current, event);
  }, []);

  const forwardVideoWheel = useCallback((event: WheelEvent) => {
    const container = asciiContainerRef.current;
    if (!container) {
      return;
    }
    const forwarded = new WheelEvent('wheel', {
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaMode: event.deltaMode,
      bubbles: true,
      cancelable: true
    });
    container.dispatchEvent(forwarded);
  }, []);

  const handleLayoutChange = useCallback((layout: AsciiLayoutInfo) => {
    setPhotoLayout({
      rawBounds: layout.namedRawBounds,
      paddedBounds: layout.namedBounds
    });
  }, []);

  const clearHoverState = useCallback(() => {
    if (hoverFrameRef.current) {
      cancelAnimationFrame(hoverFrameRef.current);
      hoverFrameRef.current = null;
    }
    hoverPointerActiveRef.current = false;
    hoverTargetRef.current = null;
    // Retain the last image while the touch reveal springs closed.
    setHoverPreviewActive(false);
  }, []);

  const resolvePhotoItemAtPoint = useCallback((
    items: PhotoLayerItem[],
    clientX: number,
    clientY: number,
    radiusPx: number
  ) => {
    const { charWidth, charHeight } = getCurrentCharMetrics();
    return resolvePhotoItemAtPointer({
      items,
      layout: hoverLayoutRef.current,
      clientX,
      clientY,
      radiusPx,
      charWidth,
      charHeight,
      scrollOffsetPx: hoverScrollOffsetRef.current
    });
  }, []);

  const resolveHoverItem = useCallback(
    (clientX: number, clientY: number) => resolvePhotoItemAtPoint(
      hoverItemsRef.current,
      clientX,
      clientY,
      getPhotoHoverRadiusPx(hoverTouchRef.current)
    ),
    [resolvePhotoItemAtPoint]
  );

  const isAsciiPhotoEntryHit = useCallback((clientX: number, clientY: number) => {
    if (!photoModeEnabled || photoStateRef.current !== 'ascii' || alignmentModeRef.current) {
      return false;
    }

    const { charWidth, charHeight } = getCurrentCharMetrics();
    return asciiClickTargets.some(name => {
      const bounds = hoverLayoutRef.current.rawBounds[name];
      if (!bounds) return false;
      const top = bounds.minY * charHeight - (bounds.fixed ? 0 : hoverScrollOffsetRef.current);
      return clientX >= bounds.minX * charWidth && clientX < (bounds.maxX + 1) * charWidth
        && clientY >= top && clientY < top + (bounds.maxY - bounds.minY + 1) * charHeight;
    });
  }, [asciiClickTargets, photoModeEnabled]);

  const updateHoverTarget = useCallback(() => {
    hoverFrameRef.current = null;
    const { x, y } = hoverCursorRef.current;
    const nextItem = resolveHoverItem(x, y);
    const nextId = nextItem?.id ?? null;
    if (nextId === hoverTargetRef.current) {
      return;
    }
    hoverTargetRef.current = nextId;
    if (nextItem) setHoveredPhotoItem(nextItem);
    setHoverPreviewActive(Boolean(nextItem));
  }, [resolveHoverItem]);

  const scheduleHoverUpdate = useCallback(() => {
    if (hoverFrameRef.current !== null) {
      return;
    }
    hoverFrameRef.current = requestAnimationFrame(updateHoverTarget);
  }, [updateHoverTarget]);

  const completePhotoEnter = useCallback(() => {
    if (!photoModeEnabled || photoStateRef.current !== 'entering'
      || Date.now() - enterStartedAtRef.current < PHOTO_ENTER_FADE_DURATION) {
      return;
    }
    if (enterTimeoutRef.current) {
      clearTimeout(enterTimeoutRef.current);
      enterTimeoutRef.current = null;
    }
    photoStateRef.current = 'photo';
    setPhotoState('photo');
    setPhotoOpacityTransition(undefined);
    setPhotoOpacity(1);
  }, [photoModeEnabled]);

  const beginPhotoEnter = useCallback(() => {
    if (!photoModeEnabled || photoStateRef.current !== 'ascii' || enterFrameRef.current !== null) {
      return;
    }
    photoParamActiveRef.current = hasPhotoParam();
    setRoomAboveOpen(true);
    const startFade = () => {
      enterFrameRef.current = null;
      if (photoStateRef.current !== 'ascii') return;
      if (enterTimeoutRef.current) clearTimeout(enterTimeoutRef.current);
      enterStartedAtRef.current = Date.now();
      photoStateRef.current = 'entering';
      setPhotoState('entering');
      setShowHighRes(true);
      setPhotoOpacityTransition(`opacity ${PHOTO_ENTER_FADE_DURATION}ms linear`);
      // This layer already exists at zero opacity. Start both fades together.
      setPhotoOpacity(1);
      enterTimeoutRef.current = window.setTimeout(completePhotoEnter, PHOTO_ENTER_FADE_DURATION);
    };
    if (centerOnEnter && maybeCenterScroll(centerOnEnter === 'always')) {
      // Let the scroll command commit and the ASCII renderer draw its new row
      // before revealing the photo, especially on the first centered entry.
      enterFrameRef.current = requestAnimationFrame(() => {
        enterFrameRef.current = requestAnimationFrame(startFade);
      });
    } else startFade();
  }, [centerOnEnter, completePhotoEnter, hasPhotoParam, maybeCenterScroll, photoModeEnabled]);

  const handleAsciiClickStart = useCallback(() => {
    beginPhotoEnter();
  }, [beginPhotoEnter]);

  const handleAsciiClickComplete = useCallback(() => {
    completePhotoEnter();
  }, [completePhotoEnter]);

  useEffect(() => {
    if (!autoEnterPhoto || !photoModeEnabled || !initialScrollReady) {
      return;
    }
    if (photoStateRef.current !== 'ascii') {
      return;
    }
    const timeout = window.setTimeout(() => {
      beginPhotoEnter();
    }, 80);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [autoEnterPhoto, beginPhotoEnter, initialScrollReady, photoModeEnabled]);

  useEffect(() => {
    if (!photoModeEnabled) {
      if (enterFrameRef.current !== null) {
        cancelAnimationFrame(enterFrameRef.current);
        enterFrameRef.current = null;
      }
      return;
    }

    const clampScale = (value: number) => Math.min(3, Math.max(0.2, value));

    const setFlashMessage = (message: string) => {
      setSaveFlashMessage(message);
      if (saveFlashTimeoutRef.current) {
        clearTimeout(saveFlashTimeoutRef.current);
      }
      saveFlashTimeoutRef.current = window.setTimeout(() => {
        setSaveFlashMessage(null);
        saveFlashTimeoutRef.current = null;
      }, 900);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key;
      const isAsciiMode = photoStateRef.current === 'ascii';

      if (key === 'a' || key === 'A') {
        if (!isAsciiMode) {
          return;
        }
        event.preventDefault();
        setAlignmentMode(prev => !prev);
        return;
      }

      if (key === 'Escape') {
        if (alignmentModeRef.current) {
          event.preventDefault();
          setAlignmentMode(false);
        }
        return;
      }

      if (!isAsciiMode || !alignmentModeRef.current) {
        return;
      }

      const isSaveKey = key === 's' || key === 'S';
      if (isSaveKey && event.shiftKey) {
        event.preventDefault();
        const payload = JSON.stringify(photoTransformRef.current, null, 2);
        try {
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(payload);
          }
          console.info('Photo align config:');
          console.info(payload);
          setFlashMessage('==COPIED==');
        } catch (error) {
          console.error('Failed to copy alignment:', error);
          setFlashMessage('==COPY FAILED==');
        }
        return;
      }

      if (isSaveKey) {
        event.preventDefault();
        if (!alignmentStorageKey) {
          setFlashMessage('==NO LOCAL KEY==');
          return;
        }
        try {
          window.localStorage.setItem(
            alignmentStorageKey,
            JSON.stringify(photoTransformRef.current)
          );
          setLocalOverrideActive(true);
          setFlashMessage('==SAVED LOCAL==');
        } catch (error) {
          console.error('Failed to save alignment:', error);
          setFlashMessage('==SAVE FAILED==');
        }
        return;
      }

      const moveStep = event.shiftKey ? 2 : 0.5;
      const scaleStep = event.shiftKey ? 0.1 : 0.02;
      const adjustStretch = (axis: 'x' | 'y', delta: number) => {
        setPhotoTransform(prev => {
          const current = axis === 'x' ? prev.stretchX : prev.stretchY;
          const nextScale = clampScale(current + delta);
          return axis === 'x'
            ? { ...prev, stretchX: nextScale }
            : { ...prev, stretchY: nextScale };
        });
      };

      switch (key) {
        case 'ArrowUp':
          event.preventDefault();
          setPhotoTransform(prev => ({ ...prev, offsetY: prev.offsetY - moveStep }));
          break;
        case 'ArrowDown':
          event.preventDefault();
          setPhotoTransform(prev => ({ ...prev, offsetY: prev.offsetY + moveStep }));
          break;
        case 'ArrowLeft':
          event.preventDefault();
          setPhotoTransform(prev => ({ ...prev, offsetX: prev.offsetX - moveStep }));
          break;
        case 'ArrowRight':
          event.preventDefault();
          setPhotoTransform(prev => ({ ...prev, offsetX: prev.offsetX + moveStep }));
          break;
        case '=':
        case '+':
          event.preventDefault();
          setPhotoTransform(prev => {
            const nextScaleX = clampScale(prev.scaleX + scaleStep);
            const nextScaleY = clampScale(prev.scaleY + scaleStep);
            return { ...prev, scaleX: nextScaleX, scaleY: nextScaleY };
          });
          break;
        case '-':
        case '_':
          event.preventDefault();
          setPhotoTransform(prev => {
            const nextScaleX = clampScale(prev.scaleX - scaleStep);
            const nextScaleY = clampScale(prev.scaleY - scaleStep);
            return { ...prev, scaleX: nextScaleX, scaleY: nextScaleY };
          });
          break;
        case '[':
        case '{':
          event.preventDefault();
          adjustStretch('x', -scaleStep);
          break;
        case ']':
        case '}':
          event.preventDefault();
          adjustStretch('x', scaleStep);
          break;
        case ',':
        case '<':
          event.preventDefault();
          adjustStretch('y', -scaleStep);
          break;
        case '.':
        case '>':
          event.preventDefault();
          adjustStretch('y', scaleStep);
          break;
        case 'r':
        case 'R':
          event.preventDefault();
          setPhotoTransform(defaultTransform);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [alignmentStorageKey, defaultTransform, photoModeEnabled]);

  useEffect(() => {
    if (!alignmentMode) {
      setSaveFlashMessage(null);
      if (saveFlashTimeoutRef.current) {
        clearTimeout(saveFlashTimeoutRef.current);
        saveFlashTimeoutRef.current = null;
      }
    }
  }, [alignmentMode]);

  useEffect(() => {
    if (photoState !== 'ascii' && alignmentMode) {
      setAlignmentMode(false);
    }
  }, [alignmentMode, photoState]);

  const exitPhotoMode = useCallback((origin: { x: number; y: number }) => {
    if (photoStateRef.current !== 'photo') {
      return;
    }
    photoStateRef.current = 'exiting';
    setPhotoState('exiting');
    // The ASCII page returns to its first row while the photos fade out in place.
    const exitOffset = hoverScrollOffsetRef.current;
    setExitScrollOffset(exitOffset);
    setRoomAboveOpen(false);
    if (exitOffset < 0) setScrollToOffset(null);
    if (exitTimeoutRef.current) {
      clearTimeout(exitTimeoutRef.current);
    }

    const normalized = {
      x: window.innerWidth ? (origin.x / window.innerWidth) * 2 - 1 : 0,
      y: window.innerHeight ? (origin.y / window.innerHeight) * 2 - 1 : 0
    };

    const overlay = document.getElementById('white-transition-overlay');
    if (overlay?.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    setPhotoOpacityTransition(`opacity ${PHOTO_EXIT_FADE_DURATION}ms linear`);
    setPhotoOpacity(0);
    setWhiteInRequest({
      position: normalized,
      token: Date.now(),
      startProgress: PHOTO_EXIT_WHITEIN_START
    });
    exitTimeoutRef.current = window.setTimeout(() => {
      setPhotoState('ascii');
      setShowHighRes(false);
      setPhotoOpacityTransition(undefined);
      setPhotoOpacity(0);
    }, PHOTO_EXIT_FADE_DURATION);
    photoHistoryPushedRef.current = false;
    exitRequestedRef.current = false;
  }, []);

  const requestPhotoExit = useCallback((origin: { x: number; y: number }) => {
    const shouldPopHistory = photoHistoryPushedRef.current;
    exitPhotoMode(origin);
    if (photoParamActiveRef.current) {
      photoParamActiveRef.current = false;
      stripPhotoParam();
      return;
    }
    if (shouldPopHistory) {
      exitRequestedRef.current = true;
      window.history.back();
    }
  }, [exitPhotoMode, stripPhotoParam]);

  useEffect(() => {
    if (!hoverPreviewEnabled || photoState !== 'ascii' || alignmentMode) {
      clearHoverState();
      return;
    }

    let touchId: number | null = null;
    let lastTouchTime = -Infinity;
    let suppressHoldClickUntil = 0;
    const movePeek = (clientX: number, clientY: number, isTouch = false) => {
      hoverPointerActiveRef.current = true;
      hoverTouchRef.current = isTouch;
      hoverCursorRef.current = { x: clientX, y: clientY };
      scheduleHoverUpdate();
    };
    const handleMouseMove = (event: MouseEvent) => {
      // Older Safari synthesizes mouse events after a touch. Those must not
      // leave a frozen peek behind after the finger has lifted.
      if (touchId !== null || performance.now() - lastTouchTime < 800 || !supportsHoverInteractions()) return;
      movePeek(event.clientX, event.clientY);
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (touchId === null && (event.pointerType === 'mouse' || event.pointerType === 'pen')) {
        movePeek(event.clientX, event.clientY);
      }
    };
    const handleTouch = (event: TouchEvent) => {
      lastTouchTime = performance.now();
      if (event.type === 'touchstart') suppressHoldClickUntil = 0;
      if (event.type === 'touchend' && touchId !== null && hoverTargetRef.current !== null
        && lastTouchTime - hoverTouchStartedAtRef.current >= 350) {
        suppressHoldClickUntil = lastTouchTime + 800;
      }
      if (event.type === 'touchend' || event.type === 'touchcancel' || event.touches.length !== 1) {
        touchId = null;
        clearHoverState();
        return;
      }
      const touch = event.touches[0];
      if (event.type === 'touchstart') {
        if (!asciiContainerRef.current?.contains(event.target as Node)) return;
        touchId = touch.identifier;
        hoverTouchStartedAtRef.current = performance.now();
      }
      if (touch.identifier !== touchId) return;
      movePeek(touch.clientX, touch.clientY, true);
    };
    const handleClick = (event: MouseEvent) => {
      // Browsers can synthesize a click after a stationary long press. Releasing
      // a held peek should close it; only a fresh quick tap should open the photo.
      const pointerType = (event as PointerEvent).pointerType;
      if (event.detail === 0 || (pointerType && pointerType !== 'touch')
        || performance.now() >= suppressHoldClickUntil
        || !asciiContainerRef.current?.contains(event.target as Node)) return;
      suppressHoldClickUntil = 0;
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const handleMouseLeave = () => {
      touchId = null;
      clearHoverState();
    };
    const handleVisibility = () => { if (document.hidden) handleMouseLeave(); };

    const handleScroll = () => {
      if (!hoverPointerActiveRef.current) return;
      scheduleHoverUpdate();
    };

    const pointerEvents = typeof window.PointerEvent === 'function';
    if (pointerEvents) window.addEventListener('pointermove', handlePointerMove, { passive: true });
    else window.addEventListener('mousemove', handleMouseMove, { passive: true });
    // Observe gestures without stealing them from scrolling or tap-to-open.
    // Capture sees touches even when the ASCII click layer stops propagation.
    const touchOptions = { capture: true, passive: true };
    window.addEventListener('click', handleClick, { capture: true });
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, handleTouch as EventListener, touchOptions);
    }
    window.addEventListener('blur', handleMouseLeave);
    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (pointerEvents) window.removeEventListener('pointermove', handlePointerMove);
      else window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('click', handleClick, { capture: true });
      for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
        window.removeEventListener(type, handleTouch as EventListener, { capture: true });
      }
      window.removeEventListener('blur', handleMouseLeave);
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('scroll', handleScroll);
      clearHoverState();
    };
  }, [alignmentMode, clearHoverState, hoverPreviewEnabled, photoState, scheduleHoverUpdate]);

  useEffect(() => {
    if (!hoverPreviewEnabled || photoState !== 'ascii' || alignmentMode) {
      return;
    }
    if (!hoverPointerActiveRef.current) {
      return;
    }
    scheduleHoverUpdate();
  }, [alignmentMode, hoverPreviewEnabled, photoState, scheduleHoverUpdate, scrollOffset]);

  useEffect(() => {
    if (photoState === 'photo' && !photoHistoryPushedRef.current) {
      if (!photoParamActiveRef.current) {
        window.history.pushState({ photoMode: true }, '', window.location.href);
        photoHistoryPushedRef.current = true;
      }
    }
  }, [photoState]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const api = {
      canEnter: photoModeEnabled,
      startEnter: () => {
        if (!photoModeEnabled) {
          return false;
        }
        beginPhotoEnter();
        return true;
      },
      completeEnter: () => {
        completePhotoEnter();
      },
      enter: () => {
        if (!photoModeEnabled) {
          return false;
        }
        beginPhotoEnter();
        return true;
      },
      exit: () => exitPhotoMode({ x: window.innerWidth / 2, y: window.innerHeight / 2 })
    };
    (window as typeof window & { __projectPhotoMode?: typeof api }).__projectPhotoMode = api;
    return () => {
      delete (window as typeof window & { __projectPhotoMode?: typeof api }).__projectPhotoMode;
    };
  }, [beginPhotoEnter, completePhotoEnter, exitPhotoMode, photoModeEnabled]);

  useEffect(() => {
    const handlePopState = () => {
      if (exitRequestedRef.current) {
        exitRequestedRef.current = false;
        return;
      }

      if (photoStateRef.current === 'photo') {
        exitPhotoMode({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2
        });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [exitPhotoMode]);

  useEffect(() => {
    if (!photoModeEnabled) {
      if (enterTimeoutRef.current) {
        clearTimeout(enterTimeoutRef.current);
        enterTimeoutRef.current = null;
      }
      if (exitTimeoutRef.current) {
        clearTimeout(exitTimeoutRef.current);
        exitTimeoutRef.current = null;
      }
      if (photoState !== 'ascii') {
        setPhotoState('ascii');
        setRoomAboveOpen(false);
        setShowHighRes(false);
        setPhotoOpacityTransition(undefined);
        setPhotoOpacity(0);
      }
      if (alignmentMode) {
        setAlignmentMode(false);
      }
    }
  }, [alignmentMode, photoModeEnabled, photoState]);

  useEffect(() => {
    return () => {
      if (enterFrameRef.current !== null) cancelAnimationFrame(enterFrameRef.current);
      if (enterTimeoutRef.current) {
        clearTimeout(enterTimeoutRef.current);
      }
      if (exitTimeoutRef.current) {
        clearTimeout(exitTimeoutRef.current);
      }
      if (saveFlashTimeoutRef.current) {
        clearTimeout(saveFlashTimeoutRef.current);
      }
    };
  }, []);

  const alignmentPhotoActive = photoModeEnabled && photoState === 'ascii' && alignmentMode;
  // Both layers must use the same character rows while they overlap.
  const photoScrollOffset = photoState === 'photo'
    ? scrollOffset
    : photoState === 'exiting' && exitScrollOffset < 0 ? exitScrollOffset : asciiScrollOffset;
  const exportPhotoLayerVisible = photoModeEnabled
    && photoState === 'ascii'
    && alwaysVisiblePhotoItems.length > 0;
  const showPhotorealisticLayer = photoModeEnabled
    && (photoState !== 'ascii' || alignmentPhotoActive || exportPhotoLayerVisible);
  const asciiOverlayOpacity = photoState === 'ascii' || photoState === 'exiting' ? 1 : 0;
  const asciiOverlayTransition = photoModeEnabled
    ? `opacity ${PHOTO_ENTER_FADE_DURATION}ms linear`
    : 'opacity 0.2s ease';
  const effectiveMaxScrollHeight = maxScrollHeight ?? maxPhotoScrollHeight;
  const photoLayerOpacity = alignmentPhotoActive
    ? ALIGNMENT_PHOTO_OPACITY
    : exportPhotoLayerVisible
      ? 1
      : (photoModeEnabled ? photoOpacity : 0);
  const photoLayerTransition = alignmentPhotoActive
    ? 'opacity 0.2s ease'
    : exportPhotoLayerVisible
      ? 'opacity 0s'
      : photoOpacityTransition;
  const photoLayerHighRes = showHighRes || alignmentPhotoActive || exportPhotoLayerVisible;
  const photoLayerItems = photoModeEnabled
    ? exportBackgroundOnly
      ? []
      : (exportPhotoLayerVisible ? alwaysVisiblePhotoItems : photoImageItems)
    : [];
  const photoLayerInteractive = !exportPhotoLayerVisible
    && (photoState === 'entering' || photoState === 'photo');
  const showPhotoVideos = showPhotorealisticLayer && !alignmentPhotoActive && !exportPhotoLayerVisible;
  useEffect(() => {
    if (!exportMetadataKey || typeof window === 'undefined') {
      return;
    }

    const charMetrics = getCurrentCharMetrics();
    const photoRects = photoImageItems.reduce<Record<string, PhotoPixelRect>>((result, item) => {
      const rect = resolvePhotoItemPixelRect(item, mergedPhotoLayout, charMetrics);
      if (rect) {
        result[item.id] = rect;
      }
      return result;
    }, {});

    (
      window as typeof window & {
        __projectPdfExport?: {
          key: string;
          charMetrics: ReturnType<typeof getCurrentCharMetrics>;
          bounds: {
            raw: PhotorealisticLayout['rawBounds'];
            padded: PhotorealisticLayout['paddedBounds'];
          };
          photoRects: Record<string, PhotoPixelRect>;
          photoItems: typeof photoImageItems;
          primaryPhotoItemId: string | null;
          primaryPhotoItem: typeof primaryExportPhotoItem;
          alwaysVisiblePhotoItemIds: string[];
          scrollOffset: number;
          viewport: { width: number; height: number };
        };
      }
    ).__projectPdfExport = {
      key: exportMetadataKey,
      charMetrics,
      bounds: {
        raw: mergedPhotoLayout.rawBounds,
        padded: mergedPhotoLayout.paddedBounds
      },
      photoRects,
      photoItems: photoImageItems,
      primaryPhotoItemId: primaryExportPhotoItem?.id ?? exportPrimaryPhotoItemId ?? null,
      primaryPhotoItem: primaryExportPhotoItem,
      alwaysVisiblePhotoItemIds,
      scrollOffset,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight
      }
    };

    return () => {
      delete (
        window as typeof window & {
          __projectPdfExport?: unknown;
        }
      ).__projectPdfExport;
    };
  }, [
    alwaysVisiblePhotoItemIds,
    exportMetadataKey,
    exportPrimaryPhotoItemId,
    mergedPhotoLayout.paddedBounds,
    mergedPhotoLayout.rawBounds,
    primaryExportPhotoItem,
    photoImageItems,
    scrollOffset
  ]);
  useEffect(() => {
    if (!showPhotoVideos) setChosenVideoId(null);
  }, [showPhotoVideos]);
  const photoVideoNodes = useMemo(() => {
    if (!showPhotoVideos || photoVideoItems.length === 0) {
      return null;
    }

    const { charWidth, charHeight } = getCurrentCharMetrics();
    if (!charWidth || !charHeight) {
      return null;
    }

    const transition = photoLayerTransition ?? (showPhotoVideos ? 'opacity 0.2s ease' : 'opacity 0s');

    const firstVideoId = photoVideoItems[0].id;
    return photoVideoItems.map(item => {
      const boundsMap = item.boundsSource === 'padded' ? mergedPhotoLayout.paddedBounds : mergedPhotoLayout.rawBounds;
      const bounds = boundsMap[item.anchorName];
      if (!bounds) {
        return null;
      }

      const widthChars = bounds.maxX - bounds.minX + 1;
      const heightChars = bounds.maxY - bounds.minY + 1;
      const scaleX = item.scaleX ?? 1;
      const scaleY = item.scaleY ?? 1;
      const width = widthChars * charWidth * scaleX;
      const height = heightChars * charHeight * scaleY;
      const left = (bounds.minX + (item.offsetX ?? 0)) * charWidth;
      const top = (bounds.minY + (item.offsetY ?? 0)) * charHeight;
      const isFixed = item.fixed ?? bounds.fixed;
      const screenTop = top - (isFixed ? 0 : photoScrollOffset);
      if (photoState === 'entering' && (screenTop >= window.innerHeight || screenTop + height <= 0)) {
        return null;
      }
      const transform = isFixed ? 'none' : `translate3d(0, ${-photoScrollOffset}px, 0)`;

      return (
        <PhotoVideoFrame
          key={item.id}
          item={item}
          isVisible={showPhotoVideos}
          startsFirst={item.id === firstVideoId}
          isActive={item.id === (chosenVideoId ?? firstVideoId)}
          onPlay={() => setChosenVideoId(item.id)}
          onForwardWheel={forwardVideoWheel}
          style={{
            position: 'fixed',
            left,
            top,
            width,
            height,
            transform,
            zIndex: 3,
            opacity: photoLayerOpacity,
            transition,
            pointerEvents: photoLayerOpacity > 0 ? 'auto' : 'none',
            willChange: 'transform, opacity'
          }}
        />
      );
    });
  }, [
    chosenVideoId,
    forwardVideoWheel,
    mergedPhotoLayout.paddedBounds,
    mergedPhotoLayout.rawBounds,
    photoLayerOpacity,
    photoLayerTransition,
    photoVideoItems,
    photoScrollOffset,
    photoState,
    showPhotoVideos
  ]);

  const alignmentPanel = useMemo<TextContentItem | null>(() => {
    if (photoState !== 'ascii' || !alignmentMode) return null;
    const formatValue = (value: number) => value.toFixed(2);
    const saveLabel = saveFlashMessage ?? 'S save local | Shift+S export';
    const overrideLabel = localOverrideActive ? '==LOCAL OVERRIDE==' : '==GLOBAL DEFAULT==';
    const panelText = [
      '==ALIGN MODE==',
      'A toggle | Esc exit',
      saveLabel,
      'Shift+R defaults',
      overrideLabel,
      'Arrows move (shift=fast)',
      '= / - scale all (shift=fast)',
      '[ / ] stretch X (shift=fast)',
      ', / . stretch Y (shift=fast)',
      'R reset',
      `dx ${formatValue(photoTransform.offsetX)} dy ${formatValue(photoTransform.offsetY)}`,
      `scx ${formatValue(photoTransform.scaleX)} scy ${formatValue(photoTransform.scaleY)}`,
      `stx ${formatValue(photoTransform.stretchX)} sty ${formatValue(photoTransform.stretchY)}`
    ].join('\n');

    return {
      name: 'align-panel',
      text: panelText,
      x: 2,
      y: 6,
      fixed: true,
      maxWidthPercent: 40
    };
  }, [
    alignmentMode,
    localOverrideActive,
    photoState,
    photoTransform.offsetX,
    photoTransform.offsetY,
    photoTransform.scaleX,
    photoTransform.scaleY,
    photoTransform.stretchX,
    photoTransform.stretchY,
    saveFlashMessage
  ]);

  const renderedTextContent = useMemo(() => {
    if (!alignmentPanel) return textContent;
    return [...textContent, alignmentPanel];
  }, [alignmentPanel, textContent]);

  return (
    <>
      {photoModeEnabled && photoLayerItems.length > 0 && (
        <PhotorealisticLayer
          items={photoLayerItems}
          layout={mergedPhotoLayout}
          scrollOffset={photoScrollOffset}
          isVisible={showPhotorealisticLayer}
          showHighRes={photoLayerHighRes}
          isInteractive={photoLayerInteractive}
          opacity={photoLayerOpacity}
          opacityTransition={photoLayerTransition}
          onLayerClick={requestPhotoExit}
          onLayerTouchEnd={requestPhotoExit}
          onForwardTouch={forwardPhotoTouch}
          onForwardWheel={forwardVideoWheel}
          zIndex={exportPhotoLayerVisible ? 0 : 2}
        />
      )}
      {photoModeEnabled && photoVideoNodes}
      {hoverPreviewEnabled && (
        <PhotoHoverWindow
          item={photoState === 'ascii' && !alignmentMode ? hoveredPhotoItem : null}
          layout={mergedPhotoLayout}
          scrollOffset={asciiScrollOffset}
          cursorRef={hoverCursorRef}
          isTouchRef={hoverTouchRef}
          isActive={photoState === 'ascii' && hoverPreviewActive && !alignmentMode}
        />
      )}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          opacity: asciiOverlayOpacity,
          transition: asciiOverlayTransition,
          pointerEvents: 'auto',
          willChange: 'opacity'
        }}
      >
        <AsciiArtGenerator
          textContent={renderedTextContent}
          maxScrollHeight={effectiveMaxScrollHeight}
          roomAbove={rowsAbove * CHAR_HEIGHT}
          roomAboveOpen={roomAboveOpen}
          initialScrollOffset={initialScrollOffset}
          scrollToOffset={scrollToOffset}
          onScrollOffsetChange={setScrollOffset}
          onLayoutChange={handleLayoutChange}
          onAsciiClickStart={asciiClickEntryEnabled && photoState === 'ascii' && !alignmentMode ? handleAsciiClickStart : undefined}
          onAsciiClickComplete={asciiClickEntryEnabled && photoState === 'ascii' && !alignmentMode ? handleAsciiClickComplete : undefined}
          asciiClickTargets={asciiClickEntryEnabled && !alignmentMode ? asciiClickTargets : []}
          asciiClickHitTest={asciiClickEntryEnabled && !alignmentMode ? isAsciiPhotoEntryHit : undefined}
          pauseAnimation={photoState === 'photo'}
          transparentBackground={true}
          disableLinks={disableLinks || photoState !== 'ascii' || alignmentMode}
          suppressTextCharacters={exportBackgroundOnly}
          whiteInRequest={whiteInRequest}
          externalContainerRef={asciiContainerRef}
        />
      </div>
    </>
  );
};

export default PhotoModeScene;
