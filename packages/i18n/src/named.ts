export const named = (name: string | null | undefined, code: string): string =>
  name === null || name === undefined || name.trim() === '' ? code : `${name} (${code})`;
