
const UUID_GROUP_ENDS = [8, 12, 16, 20] as const;

const VERSION_BYTE = 6;
const VARIANT_BYTE = 8;

const toUuidV4 = (bytes: Uint8Array): string => {
  bytes[VERSION_BYTE] = ((bytes[VERSION_BYTE] ?? 0) & 0x0f) | 0x40;
  bytes[VARIANT_BYTE] = ((bytes[VARIANT_BYTE] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

  let start = 0;
  const groups: string[] = [];

  for (const end of UUID_GROUP_ENDS) {
    groups.push(hex.slice(start, end));
    start = end;
  }
  groups.push(hex.slice(start));

  return groups.join('-');
};

export const createIdempotencyKey = (): string => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();

  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  return toUuidV4(bytes);
};
