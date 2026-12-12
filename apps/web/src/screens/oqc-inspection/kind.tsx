import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';

export type OqcKind = 'inspection' | 'request';

const KIND_KEY = 'kind';
const REQUEST = 'request';

export const readKind = (params: URLSearchParams): OqcKind =>
  params.get(KIND_KEY) === REQUEST ? 'request' : 'inspection';

export const withKind = (kind: OqcKind): URLSearchParams =>
  new URLSearchParams(kind === 'request' ? { [KIND_KEY]: REQUEST } : {});

export const OqcKindSelect = ({
  value,
  onChange,
}: {
  value: OqcKind;
  onChange: (kind: OqcKind) => void;
}) => {
  const t = messages.oqcInspection.kind;
  const id = useId();
  return (
    <div className="field-cell field-cell-unlabeled oqc-kind-select">
      <label className="visually-hidden" htmlFor={id}>
        {t.label}
      </label>
      <Select
        id={id}
        options={[
          { value: 'inspection', label: t.inspection },
          { value: 'request', label: t.request },
        ]}
        value={value}
        onChange={(next) => {
          if (next === 'inspection' || next === 'request') onChange(next);
        }}
      />
    </div>
  );
};
