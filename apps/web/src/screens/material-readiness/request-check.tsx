import { Checkbox, type Column } from '@crefle/web-ui';

export interface RequestCheckOptions<T> {
  header: string;
  getId: (row: T) => string;
  getLabel: (row: T) => string;
  canRequest: (row: T) => boolean;
  excluded: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

export const requestCheckColumn = <T,>({
  header,
  getId,
  getLabel,
  canRequest,
  excluded,
  onToggle,
}: RequestCheckOptions<T>): Column<T> => ({
  key: 'request-check',
  header,
  width: '48px',
  align: 'center',
  render: (row) => {
    const enabled = canRequest(row);
    return (
      <Checkbox
        aria-label={getLabel(row)}
        checked={enabled && !excluded.has(getId(row))}
        disabled={!enabled}
        onChange={() => onToggle(getId(row))}
      />
    );
  },
});
