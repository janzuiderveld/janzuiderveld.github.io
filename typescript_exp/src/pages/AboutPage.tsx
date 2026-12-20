import studioContact from '../assets/studio-contact.json';
import studioIntro from '../assets/studio-intro.txt?raw';
import artistBio from '../assets/artist-bio.txt?raw';
import artistProfiles from '../assets/artist-profiles.json';
import studioApproach from '../assets/studio-approach.txt?raw';
import { useEffect, useState } from 'react';
import AsciiArtGenerator from '../components/ascii-art2/AsciiArtGenerator';
import { TextContentItem } from '../components/ascii-art2/types';
import { BLOB_PADDING, updateCharMetricsForViewport } from '../components/ascii-art2/constants';
import { loadCsv } from '../utils/csv';
import {
  FALLBACK_PRESENTATIONS,
  Presentation,
  SELECTED_PRESENTATIONS_PATH,
  formatPresentationsTable,
  mapPresentation
} from '../utils/presentations';
import {
  FALLBACK_AWARDS,
  Award,
  SELECTED_AWARDS_PATH,
  formatAwardsTable,
  mapAward
} from '../utils/awards';
import {
  FALLBACK_PUBLICATIONS,
  Publication,
  SELECTED_PUBLICATIONS_PATH,
  formatPublicationsTable,
  mapPublication
} from '../utils/publications';

const ABOUT_MOBILE_SCALE = 12;
const studioEnquiries = studioContact.caption + '\n[[' + studioContact.contact + '](mailto:' + studioContact.contact + ')]';
const linkLabels = {
  '#/': 'Back to Warana',
  'mailto:jan@warana.xyz': 'Jan Zuiderveld · jan@warana.xyz',
  ['mailto:' + studioContact.contact]: studioContact.caption + ' · ' + studioContact.contact,
  [artistProfiles.cv]: 'Jan Zuiderveld · CV (PDF)',
  [artistProfiles.scholar]: 'Google Scholar',
  'https://www.instagram.com/warana.xyz/': 'Warana on Instagram',
  '#/presentations': 'All presentations',
  '/docs/Jan_Thesis_MMu.pdf': 'Unraveling Artificial Creativity',
  'https://arxiv.org/abs/2601.20546': 'Beyond Divergent Creativity',
  'https://arxiv.org/pdf/2206.01661': 'Style-Content Disentanglement in Language-Image Pretraining',
  'https://arxiv.org/pdf/2111.08462': 'Towards Lightweight Controllable Audio Synthesis'
};

const getViewportSize = () => {
  if (typeof window === 'undefined') {
    return { width: 1200, height: 900 };
  }

  const width = window.visualViewport?.width ?? window.innerWidth;
  const height = window.visualViewport?.height ?? window.innerHeight;

  return { width, height };
};

function AboutPage() {
  const [presentations, setPresentations] = useState<Presentation[]>(FALLBACK_PRESENTATIONS);
  const [awards, setAwards] = useState<Award[]>(FALLBACK_AWARDS);
  const [publications, setPublications] = useState<Publication[]>(FALLBACK_PUBLICATIONS);
  const [textContent, setTextContent] = useState<TextContentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [{ width: windowWidth, height: windowHeight }, setWindowSize] = useState(getViewportSize);

  useEffect(() => {
    const handleResize = () => {
      setWindowSize(getViewportSize());
    };
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    // Load presentations
    loadCsv(SELECTED_PRESENTATIONS_PATH)
      .then(records => {
        if (!isMounted) {
          return;
        }
        const parsed = records
          .map(mapPresentation)
          .filter((item): item is Presentation => Boolean(item));

        if (parsed.length) {
          setPresentations(current => {
            const sameLength = current.length === parsed.length;
            const sameContent = sameLength && current.every((entry, index) => (
              entry.year === parsed[index].year &&
              entry.title === parsed[index].title &&
              entry.titleNarrow === parsed[index].titleNarrow &&
              entry.venue === parsed[index].venue &&
              entry.venueNarrow === parsed[index].venueNarrow &&
              entry.location === parsed[index].location &&
              entry.locationNarrow === parsed[index].locationNarrow
            ));

            return sameContent ? current : parsed;
          });
        }
      })
      .catch(error => {
        console.error('Failed to load presentations CSV', error);
      });

    // Load awards
    loadCsv(SELECTED_AWARDS_PATH)
      .then(records => {
        if (!isMounted) {
          return;
        }
        const parsed = records
          .map(mapAward)
          .filter((item): item is Award => Boolean(item));

        if (parsed.length) {
          setAwards(current => {
            const sameLength = current.length === parsed.length;
            const sameContent = sameLength && current.every((entry, index) => (
              entry.year === parsed[index].year &&
              entry.title === parsed[index].title &&
              entry.titleNarrow === parsed[index].titleNarrow &&
              entry.organization === parsed[index].organization &&
              entry.organizationNarrow === parsed[index].organizationNarrow
            ));

            return sameContent ? current : parsed;
          });
        }
      })
      .catch(error => {
        console.error('Failed to load awards CSV', error);
      });

    // Load publications
    loadCsv(SELECTED_PUBLICATIONS_PATH)
      .then(records => {
        if (!isMounted) {
          return;
        }
        const parsed = records
          .map(mapPublication)
          .filter((item): item is Publication => Boolean(item));

        if (parsed.length) {
          setPublications(current => {
            const sameLength = current.length === parsed.length;
            const sameContent = sameLength && current.every((entry, index) => (
              entry.year === parsed[index].year &&
              entry.title === parsed[index].title &&
              entry.titleNarrow === parsed[index].titleNarrow &&
              entry.venue === parsed[index].venue &&
              entry.venueNarrow === parsed[index].venueNarrow &&
              entry.url === parsed[index].url
            ));

            return sameContent ? current : parsed;
          });
        }
      })
      .catch(error => {
        console.error('Failed to load publications CSV', error);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const { charWidth, charHeight } = updateCharMetricsForViewport(windowWidth, ABOUT_MOBILE_SCALE);
    const isNarrow = windowWidth < 720;
    const aspectRatio = windowWidth / Math.max(1, windowHeight);
    const isWideAspect = aspectRatio >= 1.0 && windowWidth >= 1120;
    const rows = Math.max(1, Math.ceil(windowHeight / charHeight));
    const titleStartRow = Math.floor((12 / 100) * rows);
    const asciiTitleHeight = 5; // Height of "ABOUT" in ascii font rows
    const subtitleOffsetRows = -10; // Gap between title and micro subtitle
    const microSubtitleHeight = 3; // Height of micro subtitle in rows
    const bioAnchorOffsetRows = isWideAspect ? -12 : -12; // Pull bio into the subtitle so they touch on wide view
    const percentFromRow = (row: number) => Math.min(100, (row / rows) * 100);
    const subtitleRow = titleStartRow + asciiTitleHeight + subtitleOffsetRows;
    const approxBioRow = subtitleRow + microSubtitleHeight + bioAnchorOffsetRows;
    const subtitleYPercent = Math.min(90, percentFromRow(subtitleRow));
    const approxBioYPercent = Math.min(90, percentFromRow(approxBioRow));
    const janArt = [
      '  _/\\_',
      ' (o  o)',
      '  \\__/'
    ].join('\n');

    const columnCount = Math.max(20, Math.floor(windowWidth / charWidth));
    const bioMaxWidthPercent = Math.min(isWideAspect ? 60 : 92, 100 * 98 / columnCount);
    // Keep table widths aligned with the bio on wide viewports
    const tableMaxWidthPercent = isWideAspect ? bioMaxWidthPercent : 94;
    const maxTableWidth = Math.max(20, Math.floor(columnCount * (tableMaxWidthPercent / 100)));
    const awardsMaxWidth = Math.max(15, Math.floor(columnCount * (tableMaxWidthPercent / 100)));

    const janText = [
      janArt,
      '==~JAN ZUIDERVELD~==',
      '[[jan@warana.xyz](mailto:jan@warana.xyz)]',
      '[[Instagram](https://www.instagram.com/warana.xyz)]',
      `[[Scholar](${artistProfiles.scholar})]`,
      `[[CV](${artistProfiles.cv})]`,
    ].join('\n');

    const presentationsTableText = formatPresentationsTable(presentations, isNarrow, maxTableWidth);
    const awardsTableText = formatAwardsTable(awards, isNarrow, awardsMaxWidth);
    const publicationsTableText = formatPublicationsTable(publications, isNarrow, maxTableWidth);

    const presentationsDrip = [
'⋰⋱⋰⋱⋰⋱⋰⋱⋰⋱⋰⋱',
'╭═╦══╦══╦══╦══╦═╮',
'╱✺╲╱✺╲╱✺╲╱✺╲╱✺╲╱✺╲',
'╲✺╱╲✺╱╲✺╱╲✺╱╲✺╱╲✺╱',
'╰═╩══╩══╩══╩══╩═╯',
      '==SELECTED PRESENTATIONS=='
    ].join('\n');

    const awardsDrip = [
      '¸,ø¤º°`°º¤ø,¸¸,ø¤º°`°º¤ø,¸¸,ø¤º°`°º¤ø,¸¸,ø¤º°`',
      '      (  @   _   @  )    (  @   _   @  )      ',
      '       \\    (o)    /      \\    (o)    /       ',
      '________)         (________)         (________',
      '°º¤ø,¸¸,ø¤º°`°º¤ø,¸¸,ø¤º°`°º¤ø,¸¸,ø¤º°`°º¤ø,¸¸',
      '',
      '==SELECTED AWARDS=='
    ].join('\n');

    const publicationsDrip = [
      '–––––––––––––––––––––',
      '–––––––––––––––––––––',
      '–––––––––––––––––––––',
      // '',
      '==SELECTED PUBLICATIONS=='
    ].join('\n');

    const presentationsBlobText = [presentationsDrip, presentationsTableText, '[[ALL PRESENTATIONS]](#/presentations)'].join('\n\n');
    const awardsBlobText = [awardsDrip, awardsTableText].join('\n');
    const publicationsBlobText = [publicationsDrip, publicationsTableText].join('\n');

    const subtitleXOffsetPercent = 0;
    const bioXOffsetPercent = 0;

    const bioApproachText = 'APPROACH';
    const janMaxWidthPercent = Math.max(100 * 22 / columnCount, isNarrow ? 32 : 26);
    const janXPercent = 98 - janMaxWidthPercent; // Position so right edge is near screen edge

    const exhibitionsAnchorOffsetY = -4;
    // Leave room for the contact block when it scrolls with the page.
    const rowsAboveTitle = columnCount < 88 ? 18 : columnCount < 145 ? 10 : 0;
    const titleY = Math.max(18, percentFromRow(rowsAboveTitle + Math.floor(0.04 * rows)));
    const exhibitionsMaxWidthPercent = tableMaxWidthPercent;
    const exhibitionsXPercent = bioXOffsetPercent;

    const textItems: TextContentItem[] = [
      { name: 'back', text: '[[<<<]](#/)', x: 2, y: 4, fixed: isWideAspect },
      { name: 'title', text: 'ABOUT', x: 0, y: titleY, centered: true, fontName: 'ascii' },
      {
        name: 'subtitle',
        text: 'ARTIFICIAL PHYSICAL INTELLIGENCE',
        x: subtitleXOffsetPercent,
        y: subtitleYPercent,
        centered: true,
        fontName: 'microAscii',
        anchorTo: 'title',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: subtitleOffsetRows,
        alignment: 'center'
      },
      {
        name: 'bio-intro',
        text: [studioIntro.trimEnd(), studioEnquiries].join('\n\n'),
        x: bioXOffsetPercent,
        y: approxBioYPercent,
        centered: true,
        anchorTo: 'subtitle',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: bioAnchorOffsetRows,
        maxWidthPercent: bioMaxWidthPercent,
        alignment: 'center'
      },
      {
        name: 'bio-approach',
        text: bioApproachText,
        x: -bioMaxWidthPercent / 2 + 12 * 100 / columnCount,
        y: 0,
        centered: true,
        fontName: 'microAscii',
        anchorTo: 'bio-intro',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: -5,
        maxWidthPercent: bioMaxWidthPercent,
        alignment: 'left'
      },
      {
        name: 'bio-middle',
        text: studioApproach.trimEnd(),
        x: bioXOffsetPercent,
        y: 0,
        centered: true,
        anchorTo: 'bio-approach',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: -10,
        maxWidthPercent: bioMaxWidthPercent,
        alignment: 'left'
      },
      {
        name: 'artist-heading',
        text: 'JAN ZUIDERVELD',
        x: 0,
        y: 0,
        centered: false,
        fontName: 'microAscii',
        anchorTo: 'bio-middle',
        anchorPoint: 'bottomLeft',
        anchorOffsetX: BLOB_PADDING,
        anchorOffsetY: -5,
        maxWidthPercent: bioMaxWidthPercent,
        alignment: 'left'
      },
      {
        name: 'artist-bio',
        text: artistBio.trimEnd(),
        x: bioXOffsetPercent,
        y: 0,
        centered: true,
        anchorTo: 'artist-heading',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: -10,
        maxWidthPercent: bioMaxWidthPercent,
        alignment: 'left'
      },
      {
        name: 'jan',
        text: janText,
        x: janXPercent,
        y: 4,
        centered: false,
        fixed: isWideAspect,
        maxWidthPercent: janMaxWidthPercent,
        alignment: 'right'
      },
      {
        name: 'exhibitions-blob',
        text: presentationsBlobText,
        x: exhibitionsXPercent,
        y: 0,
        centered: true,
        fixed: false,
        anchorTo: 'artist-bio',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: exhibitionsAnchorOffsetY,
        maxWidthPercent: exhibitionsMaxWidthPercent,
        alignment: 'center'
      },
      // Awards always below presentations
      {
        name: 'awards-blob',
        text: awardsBlobText,
        x: 0,
        y: 0,
        centered: true,
        fixed: false,
        anchorTo: 'exhibitions-blob',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: 4,
        maxWidthPercent: tableMaxWidthPercent,
        alignment: 'center'
      },
      {
        name: 'publications-blob',
        text: publicationsBlobText,
        x: 0,
        y: 0,
        centered: true,
        fixed: false,
        anchorTo: 'awards-blob',
        anchorPoint: 'bottomCenter',
        anchorOffsetY: 4,
        maxWidthPercent: tableMaxWidthPercent,
        alignment: 'center'
      }
    ];

    setTimeout(() => {
      setTextContent(textItems);
      setIsLoading(false);
    }, 50);
  }, [windowWidth, windowHeight, presentations, awards, publications]);

  return (
    <div style={{
      height: '100vh',
      width: '100vw',
      backgroundColor: 'white',
      color: 'white',
      margin: 0,
      padding: 0,
      overflow: 'clip'
    }}>
      {isLoading ? (
        <div style={{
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
        }}>
        </div>
      ) : (
        <>
          <article className="ascii-transcript">
            <h1>About Warana</h1>
            <p>{studioIntro}</p>
            <p>{studioContact.caption} · {studioContact.contact}</p>
            <h2>Approach</h2>
            <p>{studioApproach.split('//').join('')}</p>
            <h2>Jan Zuiderveld</h2>
            <p>{artistBio}</p>
          </article>
          <AsciiArtGenerator textContent={textContent} mobileScale={ABOUT_MOBILE_SCALE} nativeLinkLabels={linkLabels} />
        </>
      )}
    </div>
  );
}

export default AboutPage;
