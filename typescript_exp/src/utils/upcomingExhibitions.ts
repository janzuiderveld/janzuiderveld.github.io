import { loadCsv, parseCsv } from './csv';
import upcomingCsv from '../../public/upcoming_exhibitions.csv?raw';
import type { CsvRecord } from './csv';

export type Exhibition = {
  title: string;
  subtitle?: string;
  location?: string;
  dateRange?: string;
};

export const UPCOMING_EXHIBITIONS_PATH = '/upcoming_exhibitions.csv';

export const mapExhibition = (record: CsvRecord): Exhibition | null => {
  const title = record.title?.trim();
  const subtitle = record.subtitle?.trim();
  const location = record.location?.trim();
  const dateRange = record['date_range']?.trim() || record.dates?.trim();

  if (!title) {
    return null;
  }

  const exhibition: Exhibition = { title };

  if (subtitle) {
    exhibition.subtitle = subtitle;
  }
  if (location) {
    exhibition.location = location;
  }
  if (dateRange) {
    exhibition.dateRange = dateRange;
  }

  return exhibition;
};

export const parseUpcomingExhibitions = (records: CsvRecord[]): Exhibition[] => {
  return records
    .map(mapExhibition)
    .filter((item): item is Exhibition => Boolean(item));
};

export const FALLBACK_EXHIBITIONS = parseUpcomingExhibitions(parseCsv(upcomingCsv));

export const loadUpcomingExhibitions = async (): Promise<Exhibition[]> => {
  const records = await loadCsv(UPCOMING_EXHIBITIONS_PATH);
  return parseUpcomingExhibitions(records);
};

export const areExhibitionsEqual = (left: Exhibition[], right: Exhibition[]): boolean => {
  return left.length === right.length && left.every((entry, index) => (
    entry.title === right[index].title &&
    entry.subtitle === right[index].subtitle &&
    entry.location === right[index].location &&
    entry.dateRange === right[index].dateRange
  ));
};

export const formatUpcomingText = (entries: Exhibition[]): string => {
  const heading = '==Upcoming ⟋ ongoing==';

  if (!entries.length) {
    return `${heading}\n\n-- none scheduled --`;
  }

  const blocks = entries.map(entry => {
    const lines: string[] = [];
    if (entry.subtitle) {
      lines.push(`==${entry.subtitle}==`);
    }
    if (entry.location) {
      lines.push(`//${entry.location}//`);
    }
    if (entry.dateRange) {
      lines.push(entry.dateRange);
    }
    return lines.join('\n');
  });

  return [heading, ...blocks].join('\n\n');
};
