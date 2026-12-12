
const pad = (value: number, length: number): string => String(value).padStart(length, '0');

export const toDateTimeLabel = (isoText: string): string | null => {
  const at = new Date(isoText);
  if (Number.isNaN(at.getTime())) return null;

  return `${pad(at.getMonth() + 1, 2)}-${pad(at.getDate(), 2)} ${pad(at.getHours(), 2)}:${pad(
    at.getMinutes(),
    2,
  )}`;
};

export const toClockLabel = (isoText: string): string | null => {
  const at = new Date(isoText);
  if (Number.isNaN(at.getTime())) return null;

  return `${pad(at.getHours(), 2)}:${pad(at.getMinutes(), 2)}`;
};

export const toDurationLabel = (minutes: number): string => {
  const whole = Math.max(0, Math.trunc(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;

  return hours === 0 ? `${String(rest)}분` : `${String(hours)}시간 ${String(rest)}분`;
};

export const elapsedMinutes = (startedAt: string, now: Date): number | null => {
  const from = new Date(startedAt).getTime();
  if (Number.isNaN(from)) return null;

  return Math.max(0, Math.floor((now.getTime() - from) / 60_000));
};
