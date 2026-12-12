export const requiredEmptyClass = (value: string): string | undefined =>
  value.trim() === '' ? 'users-roles-required-empty' : undefined;
