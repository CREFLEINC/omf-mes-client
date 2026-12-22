import type { ReactNode } from 'react';

import { PopSelect } from '../../patterns/pop-select';
import { PuTiles, puCx } from '../../patterns/pop-uniform';
import { judgeOf } from './judgment';

export interface PopFact {
  label: string;
  value: ReactNode;
  wide?: boolean;
}

export const PopWorkHead = ({
  name,
  code,
  note,
  chips,
  action,
  facts,
  factsLabel,
  children,
}: {
  name: string;
  code?: string | null;
  note?: string;
  chips?: ReactNode;
  action?: ReactNode;
  facts?: readonly PopFact[];
  factsLabel: string;
  children?: ReactNode;
}) => (
  <div className="oqc-head" role="group" aria-label={factsLabel}>
    <div className="top">
      <div className="who">
        <b title={name}>{name}</b>
        <span>
          {code !== undefined && code !== null && <span>{code}</span>}
          {note !== undefined && <span>{note}</span>}
        </span>
      </div>
      <span className="chips">{chips}</span>
      {action}
    </div>
    {facts !== undefined && (
      <dl className="oqc-facts">
        {facts.map((fact) => (
          <div key={fact.label} className={fact.wide === true ? 'wide' : undefined}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
    )}
    {children}
  </div>
);

export interface PopReasonPick {
  label: string;
  placeholder: string;
  options: readonly { value: string; label: string }[] | undefined;
  value: string | null;
  hint: string;
  error: string | null;
  onChange: (code: string) => void;
}

export const PopJudgmentPanel = <V extends string>({
  label,
  codes,
  nameOf,
  value,
  disabled,
  onChange,
  reason,
}: {
  label: string;
  codes: readonly V[];
  nameOf: (code: V) => string;
  value: V | null;
  disabled: boolean;
  onChange: (code: V) => void;
  reason: PopReasonPick | null;
}) => (
  <section className="oqc-judge" aria-label={label}>
    <div className="row">
      <span className="pu-label">
        {label}
        <span className="req" aria-hidden>
          *
        </span>
      </span>
      <PuTiles
        label={label}
        cols={codes.length}
        value={value}
        disabled={disabled}
        options={codes.map((code) => ({ value: code, label: nameOf(code), judge: judgeOf(code) }))}
        onChange={onChange}
      />
      {reason !== null && (
        <PopSelect
          aria-label={reason.label}
          aria-required
          placeholder={reason.placeholder}
          options={[...(reason.options ?? [])]}
          value={reason.value}
          disabled={disabled || reason.options === undefined}
          invalid={reason.value === null || reason.error !== null}
          onChange={reason.onChange}
        />
      )}
    </div>
    {reason !== null && (
      <p className={puCx('hint', reason.error !== null && 'is-bad')}>
        <b>{reason.label}</b> {reason.error ?? reason.hint}
      </p>
    )}
  </section>
);
