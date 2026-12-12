import type { CodeValue } from './code-value-types';

export const sortForDisplay = (items: CodeValue[]): CodeValue[] =>
  [...items].sort((a, b) =>
    a.displayOrder === b.displayOrder
      ? a.code.localeCompare(b.code)
      : a.displayOrder - b.displayOrder,
  );

export const hasDuplicateDisplayOrder = (items: CodeValue[]): boolean =>
  new Set(items.map((item) => item.displayOrder)).size !== items.length;
