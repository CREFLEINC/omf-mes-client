import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';

export type IqcKind = 'inspection' | 'rejection';

export const KIND_KEY = 'kind';
const REJECTION = 'rejection';

export const readIqcKind = (params: URLSearchParams): IqcKind =>
  params.get(KIND_KEY) === REJECTION ? 'rejection' : 'inspection';

export const withIqcKind = (kind: IqcKind): URLSearchParams =>
  new URLSearchParams(kind === 'rejection' ? { [KIND_KEY]: REJECTION } : {});

export const IqcKindSelect = ({
  value,
  onChange,
}: {
  value: IqcKind;
  onChange: (kind: IqcKind) => void;
}) => {
  const t = messages.incomingRejection.kind;
  const id = useId();
  return (
    <div className="field-cell field-cell-unlabeled">
      <label className="visually-hidden" htmlFor={id}>
        {t.label}
      </label>
      <Select
        id={id}
        options={[
          { value: 'inspection', label: t.inspection },
          { value: 'rejection', label: t.rejection },
        ]}
        value={value}
        onChange={(next) => {
          if (next === 'inspection' || next === 'rejection') onChange(next);
        }}
      />
    </div>
  );
};
