import type { PermissionColumn } from './permission-catalog';
import type { RolePermission } from './types';

export interface PermissionsPayload {
  permissionCodes: string[];
}

export const toPermissionDraft = (items: readonly RolePermission[]): string[] =>
  items.map((item) => item.permissionCode);

export const togglePermissionCode = (selected: readonly string[], code: string): string[] =>
  selected.includes(code) ? selected.filter((current) => current !== code) : [...selected, code];

export const isSamePermissionSelection = (a: readonly string[], b: readonly string[]): boolean => {
  const left = new Set(a);
  const right = new Set(b);

  return left.size === right.size && [...left].every((code) => right.has(code));
};

export const permissionCatalogOrder = (columns: readonly PermissionColumn[]): string[] =>
  columns.map((column) => column.code);

export const toPermissionsPayload = (
  selectedCodes: readonly string[],
  catalogOrder: readonly string[],
): PermissionsPayload => {
  const selected = new Set(selectedCodes);
  const emitted = new Set<string>();
  const permissionCodes: string[] = [];

  const push = (code: string): void => {
    if (emitted.has(code)) return;

    emitted.add(code);
    permissionCodes.push(code);
  };

  for (const code of catalogOrder) {
    if (selected.has(code)) push(code);
  }

  for (const code of selectedCodes) push(code);

  return { permissionCodes };
};
