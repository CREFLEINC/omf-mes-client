import type { MaterialUnit } from '@omf-mes/domain';
import type { ReactNode } from 'react';

import { LotUnit } from '../lot-unit';
import { PuIcon } from './icon';
import { puCx } from './layout';

const ONE_LINE_LOT_NO_MAX = 20;

export const splitLotNo = (lotNo: string): string[] => {
  if (lotNo.length <= ONE_LINE_LOT_NO_MAX) return [lotNo];

  const half = Math.floor(lotNo.length / 2) - 1;
  const bars = [...lotNo.matchAll(/\|/gu)].map((match) => match.index + 1);
  const at = bars.reduce(
    (best, each) => (Math.abs(each - half) < Math.abs(best - half) ? each : best),
    bars[0] ?? half,
  );

  return [lotNo.slice(0, at), lotNo.slice(at)];
};

export const PuLotNo = ({ lotNo, unit = null }: { lotNo: string; unit?: MaterialUnit | null }) => {
  const [head, tail] = splitLotNo(lotNo);

  return (
    <span className="pu-lotno" title={lotNo}>
      {head}
      {tail === undefined ? null : <br />}
      {tail}
      <LotUnit unit={unit} />
    </span>
  );
};

export const PuItemName = ({
  code,
  name,
  children,
}: {
  code: ReactNode;
  name: string;
  children?: ReactNode;
}) => (
  <span className="pu-itemname">
    <span className="code">{code}</span>
    <b title={name}>{name}</b>
    {children}
  </span>
);

export const PuPlaceName = ({ name }: { name: string }) => (
  <span className="pu-placename">
    <b>{name}</b>
  </span>
);

const TickMark = ({ on }: { on: boolean }) => (
  <span className={puCx('pu-tick', on && 'is-on')} aria-hidden="true">
    {on ? <PuIcon name="check" /> : null}
  </span>
);

export const PuTick = ({
  checked,
  label,
  disabled = false,
  onToggle,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onToggle: () => void;
}) => (
  <button
    type="button"
    role="checkbox"
    className="pu-tickbtn"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={(event) => {
      event.stopPropagation();
      onToggle();
    }}
  >
    <TickMark on={checked} />
  </button>
);

export const PuTickOption = ({
  checked,
  disabled = false,
  onToggle,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    role="checkbox"
    className="pu-tickopt"
    aria-checked={checked}
    disabled={disabled}
    onClick={onToggle}
  >
    <TickMark on={checked} />
    {children}
  </button>
);

export const PuPickTile = ({
  checked,
  label,
  disabled = false,
  onToggle,
  className,
  children,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    role="checkbox"
    className={puCx('pu-picktile', className)}
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onToggle}
  >
    <TickMark on={checked} />
    {children}
  </button>
);
