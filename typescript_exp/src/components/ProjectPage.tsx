import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getCurrentCharMetrics } from './ascii-art2/constants';
import { TextContentItem } from './ascii-art2/types';
import type { FontName } from './ascii-art2/ASCII_text_renderer';
import PhotoModeScene, { type PhotoModeTransformResolver } from './photorealistic/PhotoModeScene';
import {
  PhotoContentInsets,
  PhotoLayerItem,
  PhotorealisticLayout
} from './photorealistic/PhotorealisticLayer';
import { resolveVisibleBounds, stackAroundPicture, type PictureSubject } from './photorealistic/supplementalLayout';
import { getViewportSize } from '../utils/viewport';
import productionLines from '../assets/production-lines.json';
import studioContact from '../assets/studio-contact.json';

type PhotoAlign = {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  stretchX?: number;
  stretchY?: number;
};

type ObjectFitMode = 'contain' | 'cover' | 'fill' | 'none' | 'scale-down';

type SupplementalMediaConfig = {
  position?: 'above' | 'below';
  // Height divided by width of the film or photo. Its width follows the main picture.
  heightRatio: number;
  // Empty rows between this item and the one before it, counted from visible edges.
  gap?: number;
};

type ProjectImageConfig = SupplementalMediaConfig & {
  src: string;
  webpSrc?: string;
  alt: string;
  filter?: string;
  objectFit?: ObjectFitMode;
  contentInsets?: PhotoContentInsets;
};

type ProjectVideoConfig = SupplementalMediaConfig & {
  kind: 'embed' | 'file';
  embedSrc?: string;
  videoSrc?: string;
  alt: string;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  controls?: boolean;
  playsInline?: boolean;
  objectFit?: ObjectFitMode;
};

type ImageEntry = ProjectImageConfig & {
  anchorName: string;
  id: string;
};

type VideoEntry =
  | (ProjectVideoConfig & {
    kind: 'embed';
    embedSrc: string;
    anchorName: string;
    id: string;
  })
  | (ProjectVideoConfig & {
    kind: 'file';
    videoSrc: string;
    anchorName: string;
    id: string;
  });

type ProjectPageProps = {
  title: string;
  displayTitle?: string;
  titleFontName?: FontName;
  titleCalloutText?: string;
  titleCalloutOffsetY?: number;
  bodyAnchorOffsetY?: number;
  text: string;
  asciiArt: string;
  compactAsciiArt?: string;
  photo:
    | {
      kind?: 'image';
      src: string;
      webpSrc?: string;
      alt: string;
      filter?: string;
      contentInsets?: PhotoContentInsets;
      // Where the object sits in the file. Needed when the page has films or extra photos.
      subject?: PictureSubject;
      hoverClipPath?: string;
    }
    | {
      kind: 'embed';
      embedSrc: string;
      alt: string;
    }
    | {
      kind: 'file';
      videoSrc: string;
      alt: string;
      autoplay?: boolean;
      loop?: boolean;
      muted?: boolean;
      controls?: boolean;
      playsInline?: boolean;
      objectFit?: ObjectFitMode;
    };
  align: PhotoAlign;
  photoObjectFit?: ObjectFitMode;
  backHref?: string;
  photoImages?: ProjectImageConfig[];
  photoVideos?: ProjectVideoConfig[];
  inlinePhotoLinkLabel?: string;
  showHero?: boolean;
  heroAnchorOffsetY?: number;
  photoAnchorName?: string;
  extraPhotoItems?: PhotoLayerItem[];
  photoLayoutAugmenter?: (layout: PhotorealisticLayout) => PhotorealisticLayout;
  photoModeTransformResolver?: PhotoModeTransformResolver;
  photoAlignmentKey?: string;
  photoAlignmentTargetId?: string;
  photoInitialScrollTargetId?: string;
  photoInitialScrollAlignment?: 'center' | 'start';
  photoInitialScrollPaddingRows?: number;
  photoCenterOnEnter?: boolean | 'always';
};

const DEFAULT_MEDIA_GAP = 6;
const COMPACT_LAYOUT_QUERY = '(max-width: 759px), (pointer: coarse)';

// Size and needs of a work, for curators.
const getProductionText = (title: string) => {
  const line = (productionLines.works as Record<string, string | undefined>)[title];
  const { contact } = studioContact;
  return line && `${line}\n\n${productionLines.request} [[${contact}]](mailto:${contact})`;
};

// Rows of spaces at the end of a picture count as part of it.
const countEmptyRowsBelow = (art: string) => art.replace(/\n+$/, '').split('\n').reverse().findIndex(row => row.trim() !== '');

const ProjectPage = ({
  title,
  displayTitle,
  titleFontName = 'blockAsciiDouble',
  titleCalloutText,
  titleCalloutOffsetY = 2,
  bodyAnchorOffsetY,
  text,
  asciiArt,
  compactAsciiArt = asciiArt,
  photo,
  align,
  photoObjectFit = 'cover',
  backHref = '/',
  photoImages,
  photoVideos,
  inlinePhotoLinkLabel,
  showHero = true,
  heroAnchorOffsetY = -13,
  photoAnchorName,
  extraPhotoItems,
  photoLayoutAugmenter,
  photoModeTransformResolver,
  photoAlignmentKey,
  photoAlignmentTargetId,
  photoInitialScrollTargetId,
  photoInitialScrollAlignment = 'center',
  photoInitialScrollPaddingRows = 0,
  photoCenterOnEnter = false
}: ProjectPageProps) => {
  const location = useLocation();
  const [compactLayout, setCompactLayout] = useState(() => typeof window !== 'undefined'
    && (window.matchMedia?.(COMPACT_LAYOUT_QUERY).matches ?? window.innerWidth < 760));
  useEffect(() => {
    const query = window.matchMedia?.(COMPACT_LAYOUT_QUERY);
    if (!query) return;
    const update = () => setCompactLayout(query.matches);
    update();
    if (query.addEventListener) {
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    // Safari 12 uses the older MediaQueryList listener API.
    query.addListener(update);
    return () => query.removeListener(update);
  }, []);
  const [textContent, setTextContent] = useState<TextContentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const heroName = 'hero';
  const inlinePhotoLinkName = 'inline-photo-link';
  const titleCalloutName = 'title-callout';
  const videoAnchorName = `${heroName}-video`;
  const renderedTitle = displayTitle ?? title;
  const resolvedPhotoAnchorName = photoAnchorName ?? (showHero ? heroName : 'text');
  const mainPhotoItemId = `${title}-main`;
  const resolvedInitialScrollTargetId = photoInitialScrollTargetId ?? resolvedPhotoAnchorName;
  const photoHref = useMemo(() => {
    const params = new URLSearchParams(location.search);
    params.set('photo', '1');
    return `${location.pathname}?${params}`;
  }, [location.pathname, location.search]);
  const autoEnterPhoto = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const value = (params.get('photo') ?? '').toLowerCase();
    return value === '1' || value === 'true' || value === 'on' || value === 'yes';
  }, [location.search]);
  const pdfExportMode = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const value = (params.get('pdf') ?? '').toLowerCase();
    return value === '1' || value === 'true' || value === 'on' || value === 'yes';
  }, [location.search]);
  const pdfBackgroundOnly = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const value = (params.get('pdfbg') ?? '').toLowerCase();
    return value === '1' || value === 'true' || value === 'on' || value === 'yes';
  }, [location.search]);
  const inlinePhotoLinkAnchorName = titleCalloutText ? titleCalloutName : 'title';
  const showInlinePhotoLink = Boolean(inlinePhotoLinkLabel) && !pdfExportMode;
  const bodyAnchorName = inlinePhotoLinkLabel
    ? (showInlinePhotoLink ? inlinePhotoLinkName : (titleCalloutText ? titleCalloutName : 'title'))
    : titleCalloutText
      ? titleCalloutName
      : 'title';
  const exportPrimaryPhotoItemId = pdfExportMode && photo.kind !== 'embed' && photo.kind !== 'file'
    ? mainPhotoItemId
    : undefined;

  const imageEntries = useMemo<ImageEntry[]>(() => {
    if (!photoImages?.length) {
      return [];
    }

    return photoImages.map((image, index) => ({
      ...image,
      anchorName: `${videoAnchorName}-image-${index}`,
      id: `${title}-image-${index}`
    }));
  }, [photoImages, title, videoAnchorName]);

  const videoEntries = useMemo<VideoEntry[]>(() => {
    if (!photoVideos?.length) {
      return [];
    }
    const entries: VideoEntry[] = [];
    photoVideos.forEach((video, index) => {
      const anchorName = `${videoAnchorName}-${index}`;
      const id = `${title}-video-${index}`;
      if (video.kind === 'embed' && video.embedSrc) {
        const entry: VideoEntry = {
          ...video,
          kind: 'embed',
          embedSrc: video.embedSrc,
          anchorName,
          id
        };
        entries.push(entry);
        return;
      }
      if (video.kind === 'file' && video.videoSrc) {
        const entry: VideoEntry = {
          ...video,
          kind: 'file',
          videoSrc: video.videoSrc,
          anchorName,
          id
        };
        entries.push(entry);
      }
    });
    return entries;
  }, [photoVideos, title, videoAnchorName]);

  useEffect(() => {
    setIsLoading(true);
    const heroArt = compactLayout ? compactAsciiArt : asciiArt;
    const productionText = getProductionText(title);
    const textItems: TextContentItem[] = [
      {
        name: 'title', text: renderedTitle, x: 0, y: 10, centered: true, fontName: titleFontName,
        maxWidthPercent: compactLayout && !pdfExportMode ? 88 : undefined
      },
      ...(
        pdfExportMode
          ? []
          : [
            { name: 'back', text: `[[<<<]](${backHref})`, x: 2, y: 4, fixed: true },
            {
              name: 'photo-link',
              text: `[[VISUALS]](${photoHref})`,
              x: 70,
              y: 4,
              fixed: true,
              maxWidthPercent: 30,
              alignment: 'right' as const
            }
          ]
      ),
      ...(titleCalloutText
        ? [{
          name: titleCalloutName,
          text: titleCalloutText,
          x: 0,
          y: 0,
          centered: true,
          anchorTo: 'title' as const,
          anchorPoint: 'bottomCenter' as const,
          anchorOffsetY: titleCalloutOffsetY,
          alignment: 'center' as const,
          maxWidthPercent: 68
        }]
        : []),
      ...(showInlinePhotoLink
        ? [{
          name: inlinePhotoLinkName,
          text: `[[${inlinePhotoLinkLabel}]](${photoHref})`,
          x: 0,
          y: 0,
          centered: true,
          anchorTo: inlinePhotoLinkAnchorName,
          anchorPoint: 'bottomCenter' as const,
          anchorOffsetY: -12,
          alignment: 'center' as const,
          maxWidthPercent: 50
        }]
        : []),
      {
        name: 'text',
        text,
        x: 0,
        y: 20,
        centered: true,
        maxWidthPercent: 60,
        alignment: 'left',
        anchorTo: bodyAnchorName,
        anchorPoint: 'bottomCenter',
        anchorOffsetY: bodyAnchorOffsetY ?? (showInlinePhotoLink ? 3 : 4)
      },
      ...(showHero && !pdfExportMode
        ? [{
          name: heroName,
          text: renderedTitle,
          x: 0,
          y: 0,
          preRenderedAscii: heroArt,
          centered: true,
          anchorTo: 'text' as const,
          anchorPoint: 'bottomCenter' as const,
          anchorOffsetY: heroAnchorOffsetY
        },
        ...(productionText
          ? [{
            name: 'production',
            text: productionText,
            x: 0,
            y: 0,
            centered: true,
            maxWidthPercent: 60,
            alignment: 'left' as const,
            anchorTo: heroName,
            anchorPoint: 'bottomCenter' as const,
            // As far below the picture as a text stands below its title.
            anchorOffsetY: 4 - countEmptyRowsBelow(heroArt)
          }]
          : [])]
        : [])
    ];

    const timeout = window.setTimeout(() => {
      setTextContent(textItems);
      setIsLoading(false);
    }, 50);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [
    backHref,
    bodyAnchorName,
    bodyAnchorOffsetY,
    heroName,
    inlinePhotoLinkLabel,
    showInlinePhotoLink,
    asciiArt,
    compactAsciiArt,
    photoHref,
    pdfExportMode,
    compactLayout,
    renderedTitle,
    showHero,
    heroAnchorOffsetY,
    title,
    titleCalloutText,
    titleCalloutOffsetY,
    titleFontName
  ]);

  const photoItems = useMemo<PhotoLayerItem[]>(() => [
    ...(
      photo.kind === 'embed'
        ? [{
          id: mainPhotoItemId,
          anchorName: resolvedPhotoAnchorName,
          mediaType: 'video' as const,
          kind: 'embed' as const,
          embedSrc: photo.embedSrc,
          alt: photo.alt,
          boundsSource: 'raw' as const,
          offsetX: align.offsetX,
          offsetY: align.offsetY,
          scaleX: align.scaleX,
          scaleY: align.scaleY,
          stretchX: align.stretchX ?? 1,
          stretchY: align.stretchY ?? 1
          }]
        : photo.kind === 'file'
          ? [{
            id: mainPhotoItemId,
            anchorName: resolvedPhotoAnchorName,
            mediaType: 'video' as const,
            kind: 'file' as const,
            videoSrc: photo.videoSrc,
            alt: photo.alt,
            boundsSource: 'raw' as const,
            objectFit: photo.objectFit ?? photoObjectFit,
            autoplay: photo.autoplay,
            loop: photo.loop,
            muted: photo.muted,
            controls: photo.controls,
            playsInline: photo.playsInline,
            offsetX: align.offsetX,
            offsetY: align.offsetY,
            scaleX: align.scaleX,
            scaleY: align.scaleY,
            stretchX: align.stretchX ?? 1,
            stretchY: align.stretchY ?? 1
            }]
          : [{
            id: mainPhotoItemId,
            anchorName: resolvedPhotoAnchorName,
            lowSrc: photo.src,
            highSrc: photo.src,
            webpSrc: photo.webpSrc,
            alt: photo.alt,
            filter: photo.filter,
            contentInsets: photo.contentInsets,
            hoverClipPath: photo.hoverClipPath,
            boundsSource: 'raw' as const,
            objectFit: photoObjectFit,
            offsetX: align.offsetX,
            offsetY: align.offsetY,
            scaleX: align.scaleX,
            scaleY: align.scaleY,
            stretchX: align.stretchX ?? 1,
            stretchY: align.stretchY ?? 1
          }]
    ),
    ...(extraPhotoItems ?? []),
    ...imageEntries.map(entry => ({
      id: entry.id,
      anchorName: entry.anchorName,
      lowSrc: entry.src,
      highSrc: entry.src,
      webpSrc: entry.webpSrc,
      alt: entry.alt,
      filter: entry.filter,
      contentInsets: entry.contentInsets,
      boundsSource: 'raw' as const,
      objectFit: entry.objectFit ?? photoObjectFit
    })),
    ...videoEntries.map(entry => (
      entry.kind === 'embed'
        ? {
          id: entry.id,
          anchorName: entry.anchorName,
          mediaType: 'video' as const,
          kind: 'embed' as const,
          embedSrc: entry.embedSrc,
          alt: entry.alt
        }
        : {
          id: entry.id,
          anchorName: entry.anchorName,
          mediaType: 'video' as const,
          kind: 'file' as const,
          videoSrc: entry.videoSrc,
          alt: entry.alt,
          autoplay: entry.autoplay,
          loop: entry.loop,
          muted: entry.muted,
          controls: entry.controls,
          playsInline: entry.playsInline,
          objectFit: entry.objectFit
        }
    ))
  ], [
    align.offsetX,
    align.offsetY,
    align.scaleX,
    align.scaleY,
    align.stretchX,
    align.stretchY,
    photoObjectFit,
    photo,
    extraPhotoItems,
    imageEntries,
    mainPhotoItemId,
    resolvedPhotoAnchorName,
    videoEntries
  ]);

  const supplementalEntries = useMemo(() => [...imageEntries, ...videoEntries], [imageEntries, videoEntries]);

  const defaultLayoutAugmenter = useMemo(() => {
    if (supplementalEntries.length === 0) {
      return undefined;
    }

    return (layout: PhotorealisticLayout) => {
      const hero = layout.rawBounds[resolvedPhotoAnchorName];
      if (!hero) {
        return layout;
      }
      const metrics = getCurrentCharMetrics();
      const isPicture = photo.kind !== 'embed' && photo.kind !== 'file';
      const picture = resolveVisibleBounds({
        hero,
        align,
        subject: isPicture ? photo.subject : undefined,
        contentInsets: isPicture ? photo.contentInsets : undefined,
        objectFit: photoObjectFit,
        metrics,
        viewportWidth: getViewportSize().width
      });
      const media = supplementalEntries.map(({ anchorName, position = 'above', heightRatio, gap = DEFAULT_MEDIA_GAP }) => (
        { anchorName, position, heightRatio, gap }
      ));
      const bounds = stackAroundPicture({ media, picture, text: layout.rawBounds.text, fixed: hero.fixed, metrics });
      return {
        rawBounds: { ...layout.rawBounds, ...bounds },
        paddedBounds: { ...layout.paddedBounds, ...bounds }
      };
    };
  }, [align, photo, photoObjectFit, resolvedPhotoAnchorName, supplementalEntries]);

  const combinedLayoutAugmenter = useMemo(() => {
    if (!defaultLayoutAugmenter && !photoLayoutAugmenter) {
      return undefined;
    }

    return (layout: PhotorealisticLayout) => {
      const layoutWithDefault = defaultLayoutAugmenter
        ? defaultLayoutAugmenter(layout)
        : layout;
      return photoLayoutAugmenter
        ? photoLayoutAugmenter(layoutWithDefault)
        : layoutWithDefault;
    };
  }, [defaultLayoutAugmenter, photoLayoutAugmenter]);

  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        backgroundColor: 'white',
        color: 'white',
        margin: 0,
        padding: 0,
        overflow: 'hidden'
      }}
    >
      {isLoading ? (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            backgroundColor: 'white',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 9999
          }}
        />
      ) : (
        <PhotoModeScene
          textContent={textContent}
          photoItems={photoItems}
          asciiClickTargets={showHero && !pdfExportMode ? [heroName] : []}
          autoEnterPhoto={autoEnterPhoto}
          centerOnLoad={autoEnterPhoto}
          centerOnEnter={photoCenterOnEnter}
          initialScrollTargetId={resolvedInitialScrollTargetId}
          initialScrollAlignment={photoInitialScrollAlignment}
          initialScrollPaddingRows={photoInitialScrollPaddingRows}
          alignmentKey={photoAlignmentKey}
          alignmentTargetId={photoAlignmentTargetId}
          layoutAugmenter={combinedLayoutAugmenter}
          photoModeTransformResolver={photoModeTransformResolver}
          disableLinks={pdfExportMode}
          alwaysVisiblePhotoItemIds={[]}
          exportMetadataKey={pdfExportMode ? title : undefined}
          exportPrimaryPhotoItemId={exportPrimaryPhotoItemId}
          exportBackgroundOnly={pdfBackgroundOnly}
        />
      )}
    </div>
  );
};

export default ProjectPage;
