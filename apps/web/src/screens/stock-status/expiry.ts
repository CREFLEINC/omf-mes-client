
export const EXPIRY_SOON_DAYS = 30;

export type ExpiryState = 'none' | 'soon' | 'passed';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const startOfDay = (at: Date): Date => new Date(at.getFullYear(), at.getMonth(), at.getDate());

const parseExpiryDate = (value: string): Date | null => {
  const matched = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (matched === null) return null;

  const [year, month, day] = [Number(matched[1]), Number(matched[2]), Number(matched[3])];
  const parsed = new Date(year, month - 1, day);

  const isSameDate =
    parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;

  return isSameDate ? parsed : null;
};

export const classifyExpiry = (expiryDate: string | null, today: Date): ExpiryState => {
  if (expiryDate === null) return 'none';

  const expiry = parseExpiryDate(expiryDate);

  if (expiry === null) return 'none';

  const daysLeft = Math.round((expiry.getTime() - startOfDay(today).getTime()) / MS_PER_DAY);

  if (daysLeft < 0) return 'passed';

  return daysLeft <= EXPIRY_SOON_DAYS ? 'soon' : 'none';
};
