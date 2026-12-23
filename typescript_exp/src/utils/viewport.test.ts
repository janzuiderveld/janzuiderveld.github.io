import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRowsToFill, getViewportSize } from './viewport';

const setVisualViewport = (value: Partial<VisualViewport> | null) => vi.stubGlobal('visualViewport', value);

afterEach(() => vi.unstubAllGlobals());

describe('getViewportSize', () => {
  it('uses the visual viewport as it is without pinch zoom', () => {
    setVisualViewport({ width: 1163.64, height: 654.5, scale: 1 });
    expect(getViewportSize()).toEqual({ width: 1163.64, height: 654.5 });
  });

  it('ignores pinch zoom', () => {
    setVisualViewport({ width: 1280 / 1.05, height: 800 / 1.05, scale: 1.05 });
    expect(getViewportSize()).toEqual({ width: 1280, height: 800 });
  });

  it('falls back to the window size', () => {
    setVisualViewport(null);
    expect(getViewportSize()).toEqual({ width: window.innerWidth, height: window.innerHeight });
  });
});

describe('getRowsToFill', () => {
  it('keeps the row count when rows have their full height', () => {
    expect(getRowsToFill(62, 800, 13)).toBe(62);
    expect(getRowsToFill(62, 806, 12.9999)).toBe(62);
    expect(getRowsToFill(65, 800, 13)).toBe(65);
  });

  it('adds the rows that a rounded line height leaves out', () => {
    // Safari at 90%: 13 px rows are drawn as 11 device pixels.
    const rowHeight = 11 / 0.9;
    const rows = getRowsToFill(69, 889, rowHeight);
    expect(rows * rowHeight).toBeGreaterThanOrEqual(889 - 1);
    expect(rows).toBe(73);
  });

  it('keeps the row count when the height cannot be measured', () => {
    expect(getRowsToFill(62, 800, 0)).toBe(62);
  });
});
