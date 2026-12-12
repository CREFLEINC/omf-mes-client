import { Progress } from '@crefle/web-ui';
import type { ReactNode } from 'react';

export const PopRowHead = ({ title, chips }: { title: ReactNode; chips?: ReactNode }) => (
  <span className="pop-row-head">
    <span className="pop-row-title">{title}</span>
    {chips !== undefined && chips !== null && chips !== false && (
      <span className="pop-row-chips">{chips}</span>
    )}
  </span>
);

export const PopRowInfo = ({
  children,
  className,
  columns = 1,
}: {
  children: ReactNode;
  className?: string;
  columns?: 1 | 2;
}) => (
  <span
    className={['pop-row-info', columns === 2 ? 'pop-row-info-two' : '', className ?? '']
      .filter((name) => name !== '')
      .join(' ')}
  >
    {children}
  </span>
);

export const PopRowPair = ({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) =>
  children === null || children === undefined || children === '' ? null : (
    <>
      <span className={wide ? 'pop-row-info-label pop-row-info-wide' : 'pop-row-info-label'}>
        {label}
      </span>{' '}
      <span className={wide ? 'pop-row-info-value pop-row-info-wide' : 'pop-row-info-value'}>
        {children}
      </span>
    </>
  );

export interface PopQtyProgressProps {
  current: number;
  target: number | null;
  text: string;
  label: string;
}

export const PopQtyProgress = ({ current, target, text, label }: PopQtyProgressProps) => {
  const isOver = target !== null && current > target;
  const isDone = target !== null && target > 0 && current >= target;

  return (
    <span className="pop-qty-progress">
      <span className="pop-qty-progress-text">{text}</span>
      {target !== null && (
        <Progress
          className="pop-qty-progress-bar"
          size="sm"
          value={isOver ? (target > 0 ? target : 1) : Math.min(current, target)}
          max={target > 0 ? target : 1}
          tone={isOver ? 'warning' : isDone ? 'success' : 'primary'}
          label={label}
          valueText={text}
        />
      )}
    </span>
  );
};
