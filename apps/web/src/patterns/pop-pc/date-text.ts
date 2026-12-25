export const isoDateOf = (text: string): string | null => {
  const digits = text.replace(/\D/g, '');
  if (digits.length !== 8) return null;

  const iso = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
  const at = new Date(`${iso}T00:00:00Z`);

  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== iso ? null : iso;
};
