import type { Location } from './types';

export const shownNameOf = (location: Location): string | null => {
  const alias = location.aliasName?.trim() ?? '';
  if (alias !== '') return alias;
  const name = location.locationName.trim();

  return name === '' || name === location.locationCode ? null : name;
};

const withoutMarks = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/đ/gu, 'd');

export const searchLocations = (locations: readonly Location[], query: string): Location[] => {
  const words = withoutMarks(query)
    .split(/\s+/u)
    .filter((word) => word !== '');

  if (words.length === 0) return [...locations];

  return locations.filter((location) => {
    const texts = [shownNameOf(location) ?? '', location.locationCode].map((text) =>
      withoutMarks(text).replace(/\s+/gu, ''),
    );

    return words.every((word) => texts.some((text) => text.includes(word)));
  });
};
