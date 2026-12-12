
export const calendarCodeBase = (plantCode: string | null, year: number): string =>
  plantCode === null ? `CAL-${String(year)}` : `CAL-${plantCode}-${String(year)}`;

export const nextCalendarCode = (base: string, codes: readonly string[]): string => {
  const pattern = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-(\\d+))?$`);
  const numbers = codes
    .map((code) => pattern.exec(code))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => (match[1] === undefined ? 1 : Number(match[1])));

  if (numbers.length === 0) return base;

  return `${base}-${String(Math.max(...numbers) + 1).padStart(2, '0')}`;
};
