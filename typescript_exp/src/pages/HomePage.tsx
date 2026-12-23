import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import AsciiArtGenerator from '../components/ascii-art2/AsciiArtGenerator';
import { BLOB_PADDING, BLOB_REACH_ROWS, deriveScaleFactor, getCurrentCharMetrics } from '../components/ascii-art2/constants';
import type { AsciiLayoutInfo } from '../components/ascii-art2/types';
import {
  areExhibitionsEqual,
  FALLBACK_EXHIBITIONS,
  formatUpcomingText,
  loadUpcomingExhibitions
} from '../utils/upcomingExhibitions';
import type { Exhibition } from '../utils/upcomingExhibitions';
// You might want to add your own ASCII art for the homepage
// import homeAsciiArt from '../assets/home/home_ascii.txt?raw';

// Define the type for text content items more explicitly
type TextContentItem = {
  text: string;
  x: number;
  y: number;
  isTitle?: boolean;
  centered?: boolean;
  preRenderedAscii?: string;
  useSmallFont?: boolean;
  fixed?: boolean;
  maxWidthPercent?: number;
  alignment?: 'left' | 'center' | 'right';
  name?: string; // Unique identifier for anchoring
  anchorTo?: string; // Name of the textbox to anchor to
  anchorOffsetX?: number; // Horizontal offset from the anchor
  anchorOffsetY?: number; // Vertical offset from the anchor
  anchorPoint?: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'center' | 'bottomCenter' | 'middleLeft' | 'middleRight'; // Anchor point
  fontName?: 'regular' | 'ascii' | 'smallAscii'; // Add fontName explicitly if needed
};

type HomePageProps = {
  compatibilityOverlayActive?: boolean;
};

const HOME_SUBTITLE = '.';
// const HOME_SUBTITLE = '';

const HOME_TITLE_ASCII =  
"\\\\   \\\\  //   // \\  –––––––––\\\\ //––––\\\\||\\ \\  ||–\\–\\\n" +
" \\\\   \\\\//   // ^ \\ |||––––––||//      \\\\||\\ \\ ||  \\ \\\n" +
"  \\\\  /__\\  // /–\\ \\|||______//\\\\––––––//| \\ \\|||–\\ \\ \\\n" +
"   \\\\//  \\\\// /   \\ \\|| ||\\ \\\\ //–––––//||  \\ \\||  \\ \\ \\\n" +
"    \\/    \\/_/     \\_\\|_|| \\_\\\\/      \\\\||   \\_||   \\_\\_\\";
// The last two columns of the A cover the origin. Balance the three added
// columns on the left so the original word and its central dot stay aligned.
const AXES = ['  x', ' ↑', '│ y', '↗', '─→z'];
const HOME_TITLE_WITH_AXES = HOME_TITLE_ASCII.split('\n')
  .map((row, i) => '   ' + row + AXES[i])
  .join('\n');
const ABOUT_LINK_LABEL = 'ABOUT';
const ABOUT_LINK_TEXT = `[${ABOUT_LINK_LABEL}](#/about)`;
const ABOUT_PADDING_X = 3;
const ABOUT_CORE_PREFIX = '–';
const ABOUT_CORE_SUFFIX = '–';
const ABOUT_CORE_VISIBLE = `${ABOUT_CORE_PREFIX}${' '.repeat(ABOUT_PADDING_X)}${ABOUT_LINK_LABEL}${' '.repeat(ABOUT_PADDING_X)}${ABOUT_CORE_SUFFIX}`;
const ABOUT_CORE_TEXT = `${ABOUT_CORE_PREFIX}${' '.repeat(ABOUT_PADDING_X)}${ABOUT_LINK_TEXT}${' '.repeat(ABOUT_PADDING_X)}${ABOUT_CORE_SUFFIX}`;
const ABOUT_CORE_WIDTH = ABOUT_CORE_VISIBLE.length;
const buildBurstLine = (placements: Array<[number, string]>) => {
  const chars = Array.from({ length: ABOUT_CORE_WIDTH }, () => ' ');
  placements.forEach(([index, char]) => {
    if (index >= 0 && index < chars.length) {
      chars[index] = char;
    }
  });
  return chars.join('');
};
const ABOUT_CENTER = Math.floor(ABOUT_CORE_WIDTH / 2);
const ABOUT_RAY_OFFSET = Math.max(3, Math.floor(ABOUT_CORE_WIDTH / 2) - 3);
const ABOUT_LEFT_RAY = Math.max(1, ABOUT_CENTER - ABOUT_RAY_OFFSET);
const ABOUT_RIGHT_RAY = Math.min(ABOUT_CORE_WIDTH - 2, ABOUT_CENTER + ABOUT_RAY_OFFSET);
const ABOUT_AIR_OFFSET = Math.max(2, Math.floor(ABOUT_CORE_WIDTH / 2) - 1);
const ABOUT_TOP_BURST = buildBurstLine([
  [ABOUT_LEFT_RAY, '⟍'],
  [ABOUT_CENTER, '|'],
  [ABOUT_RIGHT_RAY, '⟋']
]);
const ABOUT_AIRY_LINE = buildBurstLine([
  [ABOUT_CENTER - ABOUT_AIR_OFFSET, '.'],
  [ABOUT_CENTER + ABOUT_AIR_OFFSET, '.']
]);
const ABOUT_BOTTOM_BURST = buildBurstLine([
  [ABOUT_LEFT_RAY, '⟋'],
  [ABOUT_CENTER, '|'],
  [ABOUT_RIGHT_RAY, '⟍']
]);
const ABOUT_BOX_LINES = [
  { name: 'about-burst-top', text: ABOUT_TOP_BURST, offsetY: -2 },
  { name: 'about-air-top', text: ABOUT_AIRY_LINE, offsetY: -1 },
  { name: 'about', text: ABOUT_CORE_TEXT, offsetY: 0 },
  { name: 'about-air-bottom', text: ABOUT_AIRY_LINE, offsetY: 1 },
  { name: 'about-burst-bottom', text: ABOUT_BOTTOM_BURST, offsetY: 2 },
];
const TITLE_TO_SUBTITLE_OFFSET_Y = -BLOB_PADDING + 0;
// const TITLE_TO_SUBTITLE_OFFSET_Y = -BLOB_PADDING + 4;
// const SUBTITLE_TO_UPCOMING_OFFSET_Y = -BLOB_PADDING + 6;
const ABOUT_TO_UPCOMING_OFFSET_Y = 3;
const WORKS_HEADING = '==Works==';
// Leaves a single row of ASCII between the clouds around the upcoming list and the works.
const UPCOMING_TO_WORKS_OFFSET_Y = BLOB_REACH_ROWS * 2 + 2 - BLOB_PADDING;
const WORKS_HEADING_TO_FIRST_WORK_ROWS = 4;

const getStableScatterOffset = (key: string) => {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0;
  }
  return (Math.abs(hash) % 21) - 10;
};

const HOME_INTRO_RIPPLE_KEY = 'homeIntroRippleSeen';

const hasSeenHomeIntroRipple = () => {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    return sessionStorage.getItem(HOME_INTRO_RIPPLE_KEY) === 'true';
  } catch (error) {
    console.warn('Unable to read intro ripple flag', error);
    return false;
  }
};

const markHomeIntroRippleSeen = () => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    sessionStorage.setItem(HOME_INTRO_RIPPLE_KEY, 'true');
  } catch (error) {
    console.warn('Unable to store intro ripple flag', error);
  }
};

function HomePage({ compatibilityOverlayActive = false }: HomePageProps) {
  // console.log("HomePage component rendering - should only show on homepage route");

  const [textContent, setTextContent] = useState<TextContentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [initialScrollOffset, setInitialScrollOffset] = useState<number | null>(null);
  const [narrowShiftRows, setNarrowShiftRows] = useState(0);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [windowHeight, setWindowHeight] = useState(window.innerHeight);
  // The drawing needs 63 grid cells plus a margin on either side.
  const mobileScale = windowWidth < 351 ? 8 : undefined;
  const viewportRows = Math.ceil(windowHeight / deriveScaleFactor(windowWidth, mobileScale));
  const titleToAboutRows = Math.max(14, Math.min(50, viewportRows - 15));
  const asciiContainerRef = useRef<HTMLDivElement | null>(null);
  const introRippleTimeoutRef = useRef<number | null>(null);
  const introRippleAttemptsRef = useRef(0);
  const introRippleScheduledRef = useRef(false);
  const hasBootstrappedContentRef = useRef(false);
  const layoutCorrectionAppliedRef = useRef(false);
  const [exhibitions, setExhibitions] = useState<Exhibition[]>(FALLBACK_EXHIBITIONS);

  // Always use the stacked (narrow) layout.
  const isNarrow = true;

  useEffect(() => {
    if (!isNarrow) {
      setInitialScrollOffset(null);
      setNarrowShiftRows(0);
    }
  }, [isNarrow]);

  useEffect(() => {
    layoutCorrectionAppliedRef.current = false;
  }, [windowWidth, windowHeight, exhibitions]);

  const handleLayoutChange = useCallback((layout: AsciiLayoutInfo) => {
    if (!isNarrow) {
      return;
    }
    if (layoutCorrectionAppliedRef.current) {
      return;
    }

    const upcomingBounds = layout.namedRawBounds.upcoming;
    const height = layout.size.height;
    const { charHeight } = getCurrentCharMetrics();

    if (!upcomingBounds || !height || !charHeight) {
      return;
    }

    const rows = Math.ceil(height / charHeight);
    const bottomPaddingRows = 2;
    const targetRow = rows - 1 - bottomPaddingRows;
    const baseUpcomingRow = upcomingBounds.minY - narrowShiftRows;
    const nextShiftRows = Math.max(0, targetRow - baseUpcomingRow);
    const nextScrollRows = Math.max(0, baseUpcomingRow - targetRow);
    const nextOffset = nextScrollRows * charHeight;

    layoutCorrectionAppliedRef.current = true;
    setInitialScrollOffset(prev => (prev === nextOffset ? prev : nextOffset));
    setNarrowShiftRows(prev => (prev === nextShiftRows ? prev : nextShiftRows));
  }, [isNarrow, narrowShiftRows]);

  const triggerIntroRipple = useCallback(() => {
    if (introRippleScheduledRef.current || hasSeenHomeIntroRipple()) {
      return;
    }

    introRippleScheduledRef.current = true;
    introRippleAttemptsRef.current = 0;

    const attemptRipple = () => {
      const container = asciiContainerRef.current;
      const pre = container?.querySelector('pre');
      const rect = pre?.getBoundingClientRect();

      if (!rect || rect.width === 0 || rect.height === 0) {
        introRippleAttemptsRef.current += 1;
        if (introRippleAttemptsRef.current <= 4) {
          introRippleTimeoutRef.current = window.setTimeout(attemptRipple, 150);
          return;
        }
        introRippleScheduledRef.current = false;
        return;
      }

      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      window.dispatchEvent(new MouseEvent('mousemove', {
        clientX: centerX,
        clientY: centerY,
        bubbles: true
      }));

      window.dispatchEvent(new MouseEvent('click', {
        clientX: centerX,
        clientY: centerY,
        bubbles: true
      }));

      markHomeIntroRippleSeen();
    };

    introRippleTimeoutRef.current = window.setTimeout(attemptRipple, 160);
  }, []);

  // Effect to update window dimensions state on resize
  useEffect(() => {
    const handleResize = () => {
      setWindowWidth(window.innerWidth);
      setWindowHeight(window.innerHeight); // Update height as well
    };
    window.addEventListener('resize', handleResize);
    // Cleanup listener on component unmount
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isLoading || compatibilityOverlayActive || hasSeenHomeIntroRipple()) {
      return;
    }

    triggerIntroRipple();

    return () => {
      if (introRippleTimeoutRef.current !== null) {
        window.clearTimeout(introRippleTimeoutRef.current);
      }
    };
  }, [compatibilityOverlayActive, isLoading, triggerIntroRipple]);

  useEffect(() => {
    let isMounted = true;

    loadUpcomingExhibitions()
      .then(parsed => {
        if (!isMounted) {
          return;
        }

        if (parsed.length) {
          setExhibitions(current => (
            areExhibitionsEqual(current, parsed) ? current : parsed
          ));
        }
      })
      .catch(error => {
        console.error('Failed to load upcoming exhibitions CSV', error);
      });

    return () => {
      isMounted = false;
    };
  }, []);


  const preRenderedArt = useMemo(() => {
    return {
      // If you add ASCII art for the homepage, include it here
      // home: homeAsciiArt,
    };
  }, []);

  useEffect(() => {
    let generationTimeout: number | null = null;

    const generateTextContent = () => {
      if (!hasBootstrappedContentRef.current) {
        setIsLoading(true);
      }
      try {
        const upcomingText = formatUpcomingText(exhibitions);

        // Extract individual works from the works text
        const works = [
          { title: "[[Personal Audio Guide]](#guide)", x: 16, y: 18, name: "work-guide" },
          { title: "[[Security Machine]](#/security)", x: 18, y: 19, name: "work-security" },
          { title: "[[B10d13$3L-LLM]](#/biodiesellm)", x: 20, y: 19, name: "work-biodiesellm" },
          { title: "[[Vending Machine Organoid]](#vending)", x: 24, y: 20, name: "work-vending" },
          { title: "[[Life on _]](#camera)", x: 19, y: 22, name: "work-camera" },
          { title: "[[Coffee Machine]](#coffee)", x: 72, y: 39, name: "work-coffee" },
          { title: "[[Copy Machine]](#copy)", x: 78, y: 55, name: "work-copy" },
          { title: "[[Microwave]](#microwave)", x: 85, y: 30, name: "work-microwave" },
          { title: "[[This is not a fish]](#fish)", x: 8, y: 39, name: "work-fish" },
          { title: "[[Conversations Beyond the Ordinary]](#conversations-beyond-the-ordinary)", x: 40, y: 72, name: "work-conversations" },
          { title: "[[Shedrick]](#shedrick)", x: 92, y: 22, name: "work-shedrick" },
          { title: "[[REDACTED(WIP)]](#/construction)", x: 25, y: 49, name: "work-radio" },
          { title: "[[Touching Distance]](#/construction)", x: 33, y: 80, name: "work-touching" },
          { title: "[[Lasers]](#/construction)", x: 26, y: 77, name: "work-lasers" },
        ];

        let textItems: TextContentItem[] = [];

        const titleOffsetY = 50 + narrowShiftRows;
        // --- Narrow Layout (Anchored - Portrait/Tall Viewport) ---
        // Title is the first element, positioned near the top center
        textItems = [
          { name: "title", text: "WARANA>", preRenderedAscii: HOME_TITLE_WITH_AXES, x: 0, y: titleOffsetY, centered: true, fontName: 'ascii' },
          {
            name: 'subtitle',
            text: HOME_SUBTITLE,
            x: 0,
            y: 0,
            centered: true,
            anchorTo: 'title',
            anchorPoint: 'bottomCenter',
            anchorOffsetY: TITLE_TO_SUBTITLE_OFFSET_Y,
            alignment: 'center',
            maxWidthPercent: 90
          },
          // Anchor the about box below the center of "title"
          ...ABOUT_BOX_LINES.map(line => {
            const isCenterLine = line.name === 'about';
            return {
              name: line.name,
              text: line.text,
              x: 0,
              y: 0,
              centered: true,
              anchorTo: isCenterLine ? 'title' : 'about',
              anchorPoint: 'center' as const,
              anchorOffsetY: isCenterLine ? titleToAboutRows : line.offsetY,
              alignment: 'center' as const,
              maxWidthPercent: 80
            };
          }),
          // Anchor "upcoming" below the center of the about box
          { name: "upcoming", text: upcomingText, x: 0, y: 0, centered: true, anchorTo: "about-burst-bottom", anchorPoint: 'center' as const, anchorOffsetY: ABOUT_TO_UPCOMING_OFFSET_Y, alignment: "center" as const, maxWidthPercent: 80 },
          // As far above the first work as the upcoming heading is above its first entry
          { name: "works-heading", text: WORKS_HEADING, x: 0, y: 0, centered: true, anchorTo: "upcoming", anchorPoint: 'bottomRight' as const, anchorOffsetY: UPCOMING_TO_WORKS_OFFSET_Y, alignment: "center" as const },
          // Add individual works anchored one after another, below the center of the previous one
          ...works.map((work, index) => {
            const anchorTo = index === 0 ? "upcoming" : works[index - 1].name;
            const isFirstWork = index === 0;
            return {
              name: work.name,
              text: work.title,
              centered: true,
              x: getStableScatterOffset(work.name), // Preserve the scattered layout without re-randomizing on every regeneration
              y: 0,
              anchorTo: anchorTo,
              anchorPoint: isFirstWork ? 'bottomRight' as const : 'center' as const, // Anchor to bottom of upcoming text
              anchorOffsetY: isFirstWork ? UPCOMING_TO_WORKS_OFFSET_Y + WORKS_HEADING_TO_FIRST_WORK_ROWS : 15, // Larger gaps for Safari mobile rendering
              alignment: "center" as const,
              isTitle: false,
              useSmallFont: true
            };
          }),
          // // Add a spacer at the end to ensure Safari recognizes there's scrollable space beyond the last item
          // {
          //   name: "spacer",
          //   text: "\n\n\n\n\n\n\n\n\n\n.", // Multiline spacer to extend content height in portrait
          //   x: 0,
          //   y: 0,
          //   centered: true,
          //   anchorTo: works[works.length - 1].name,
          //   anchorPoint: 'center' as const,
          //   anchorOffsetY: 60,
          //   alignment: "center" as const
          // }
        ];

        const applyTextItems = () => {
          setTextContent(textItems);
          hasBootstrappedContentRef.current = true;
          setIsLoading(false);
        };

        if (hasBootstrappedContentRef.current) {
          applyTextItems();
        } else {
          // Keep the initial white load while avoiding delayed writes for later layout corrections.
          generationTimeout = window.setTimeout(applyTextItems, 150);
        }

      } catch (error) {
        console.error("Error generating text content:", error);
        setIsLoading(false);
      }
    };

    generateTextContent();
    return () => {
      if (generationTimeout !== null) {
        window.clearTimeout(generationTimeout);
      }
    };
  // Rerun this effect when window dimensions change or new exhibition data arrives
  }, [windowWidth, windowHeight, titleToAboutRows, preRenderedArt, exhibitions, narrowShiftRows]);

  return (
    <div style={{
      height: '100vh',
      width: '100vw',
      backgroundColor: 'white',
      color: 'white', // Text color is handled by AsciiArtGenerator internally? Check component styles.
      margin: 0,
      padding: 0,
      overflow: 'hidden'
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
          {/* Loading screen remains white */}
        </div>
      ) : (
        // Pass the dynamically generated textContent
        <AsciiArtGenerator
          textContent={textContent}
          mobileScale={mobileScale}
          initialScrollOffset={initialScrollOffset ?? undefined}
          onLayoutChange={handleLayoutChange}
          externalContainerRef={asciiContainerRef}
        />
      )}
    </div>
  );
}

export default HomePage; 
