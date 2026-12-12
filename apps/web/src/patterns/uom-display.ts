const SUPERSCRIPT: Record<string, string> = { '2': '²', '3': '³' };

export const displayUom = (code: string): string =>
  code
    .toLowerCase()
    .replace(
      /([a-z])([23])\b/g,
      (_, letter: string, power: string) => `${letter}${SUPERSCRIPT[power] ?? power}`,
    );
