export const splitCodeName = (label: string, missing: string): { code: string; name: string } => {
  const at = label.indexOf(' · ');
  return at < 0
    ? { code: label, name: missing }
    : { code: label.slice(0, at), name: label.slice(at + 3) };
};
