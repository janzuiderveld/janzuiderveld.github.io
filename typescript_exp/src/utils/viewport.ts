type Viewport = { width: number; height: number };

// The size of the page's viewport. Pinch zoom only magnifies it, so the visual
// viewport is scaled back; otherwise a slight pinch leaves the last rows blank.
export const getViewportSize = (): Viewport => {
  const visual = window.visualViewport;
  if (!visual) {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  const scale = visual.scale || 1;
  return scale === 1
    ? { width: visual.width, height: visual.height }
    : { width: Math.round(visual.width * scale), height: Math.round(visual.height * scale) };
};

// Safari rounds zoomed line heights down to whole pixels, up to 11% at some
// page zoom levels. Add only the rows needed to reach the bottom edge again.
export const getRowsToFill = (rows: number, height: number, rowHeight: number) => (
  rowHeight > 0 ? Math.max(rows, Math.ceil(height / rowHeight - 0.05)) : rows
);

const PROBE_ROWS = 100;

export const measureRowHeight = (element: HTMLElement) => {
  const probe = element.cloneNode(false) as HTMLElement;
  probe.style.height = 'auto';
  probe.style.visibility = 'hidden';
  probe.textContent = Array(PROBE_ROWS).fill('.').join('\n');
  element.parentNode?.appendChild(probe);
  const rowHeight = probe.offsetHeight / PROBE_ROWS; // unlike a client rect, never scaled by the zoom
  probe.remove();
  return rowHeight;
};
