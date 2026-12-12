import { plantToday, toPlantDateTimeParts } from '../plant-time';
import { FitLine } from '../fit-line';

export const TraceText = ({ text, mono = false }: { text: string; mono?: boolean }) =>
  text === '' ? null : (
    <FitLine text={text} className={mono ? 'trace-tree-fit mono-cell' : 'trace-tree-fit'} />
  );

export const lotStatusTone = (statusCode: string): 'success' | 'warning' | 'error' | 'idle' => {
  if (statusCode === 'NORMAL') return 'success';
  if (statusCode === 'INSPECTION_PENDING' || statusCode === 'HOLD') return 'warning';
  if (statusCode === 'DEFECTIVE' || statusCode === 'SCRAPPED') return 'error';
  return 'idle';
};

export const iqcTone = (code: string): 'success' | 'error' | 'warning' =>
  code === 'ACCEPTED' ? 'success' : code === 'REJECTED' ? 'error' : 'warning';

export const shortDateTime = (
  value: string | null,
  dateOnly = false,
  today = plantToday(),
): string => {
  if (value === null) return '';
  const parts = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? { date: value, time: '' }
    : toPlantDateTimeParts(value);
  if (parts === null) return value;
  const thisYear = parts.date.slice(0, 4) === today.slice(0, 4);
  if (!thisYear) return parts.date;
  const date = parts.date.slice(5);
  return dateOnly || parts.time === '' ? date : `${date} ${parts.time}`;
};
