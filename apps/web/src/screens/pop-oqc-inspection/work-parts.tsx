import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PopSelect } from '../../patterns/pop-select';
import { PuInput, PuTiles, puCx } from '../../patterns/pop-uniform';
import { JUDGMENT_CHANGE_REASON_MAX } from '../oqc-inspection/judgment-change';
import { judgeOf } from './judgment';

const tChange = messages.oqcInspection.result.judgmentChange;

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

export const CHANGE_REASON_KEY = 'judgment-change-reason';

/** 불합격 항목이 있는데 합격을 골랐을 때의 사유 — 필요 없으면 null. */
export interface PopChangeReason {
  value: string;
  onChange: (reason: string) => void;
}

export const PopJudgmentPanel = <V extends string>({
  label,
  codes,
  nameOf,
  value,
  disabled,
  onChange,
  reason,
  changeReason,
  isChangeTarget,
  onChangeFocus,
}: {
  label: string;
  codes: readonly V[];
  nameOf: (code: V) => string;
  value: V | null;
  disabled: boolean;
  onChange: (code: V) => void;
  reason: PopReasonPick | null;
  changeReason: PopChangeReason | null;
  isChangeTarget: boolean;
  onChangeFocus: () => void;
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
    {changeReason !== null && (
      <label className="row">
        <span className="pu-label">
          {tChange.reason}
          <span className="req" aria-hidden>
            *
          </span>
        </span>
        <PuInput
          data-pad-key={CHANGE_REASON_KEY}
          aria-label={tChange.reason}
          aria-required
          autoComplete="off"
          placeholder={tChange.reasonPlaceholder}
          maxLength={JUDGMENT_CHANGE_REASON_MAX}
          value={changeReason.value}
          disabled={disabled}
          target={isChangeTarget}
          need={changeReason.value.trim() === ''}
          onFocus={onChangeFocus}
          onChange={(event) => {
            changeReason.onChange(event.target.value);
          }}
        />
      </label>
    )}
  </section>
);
