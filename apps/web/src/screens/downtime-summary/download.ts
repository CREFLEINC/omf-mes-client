import {
  escapeCsvField,
  saveCsv,
  toCsvText,
  type CsvColumn as SharedCsvColumn,
} from '../../patterns/csv';
import type { DistributionRow } from './types';

export { escapeCsvField, saveCsv };

export type CsvColumn = SharedCsvColumn<DistributionRow>;

export const toCsv = (rows: readonly DistributionRow[], columns: readonly CsvColumn[]): string =>
  toCsvText(columns, rows);
