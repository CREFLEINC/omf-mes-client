const EMPTY = '—';

export const PcItemSpec = ({ spec }: { spec: string | null | undefined }) => {
  const text = spec?.trim() || EMPTY;

  return <span title={text === EMPTY ? undefined : text}>{text}</span>;
};
