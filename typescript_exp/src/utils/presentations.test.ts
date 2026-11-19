import { expect, it } from 'vitest';
import { formatPresentationsTable } from './presentations';

const entries = [
  { year: '2026', title: 'A'.repeat(70), venue: 'Short venue', location: 'Rotterdam (NL)' },
  { year: '2025', title: 'Short title', venue: 'B'.repeat(50), location: 'Los Angeles (US)' },
];

it.each([20, 62, 98, 140, 200])('centers the visible table without shifting individual rows at %i cells', width => {
  const rows = formatPresentationsTable(entries, false, width).split('\n');
  const tableWidth = rows[0].length;
  expect(tableWidth).toBeLessThanOrEqual(width);
  expect(Math.max(...rows.map(row => row.trimEnd().length))).toBe(tableWidth);
  expect(rows[1].length).toBe(tableWidth);
  const separators = (row: string) => [...row.matchAll(/\|/g)].map(match => match.index);
  expect(separators(rows[0])).toHaveLength(3);
  expect(separators(rows[1])).toEqual(separators(rows[0]));
  if (width === 200) expect(rows.join('\n')).not.toContain('...');
});

it('sizes the last column to the displayed location on narrow screens', () => {
  const narrowEntries = entries.map(entry => ({ ...entry, locationNarrow: 'NL' }));
  const rows = formatPresentationsTable(narrowEntries, true, 200).split('\n');
  expect(rows.every(row => row.endsWith(' | NL'))).toBe(true);
});
