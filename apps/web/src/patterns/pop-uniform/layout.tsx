import { messages } from '@omf-mes/i18n';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { PuIcon, type PuIconName } from './icon';

const t = messages.popUniform;

const cx = (...names: (string | false | null | undefined)[]): string =>
  names.filter((name) => typeof name === 'string' && name !== '').join(' ');

export const PuScreen = ({
  steps,
  actionBar,
  children,
  className,
  band = false,
  labelledBy,
}: {
  steps?: ReactNode;
  actionBar?: ReactNode;
  children: ReactNode;
  className?: string;
  band?: boolean;
  labelledBy?: string;
}) => (
  <section className={cx('pu-screen', className)} aria-labelledby={labelledBy}>
    {steps}
    <div className={cx('pu-main', band && 'with-band')}>{children}</div>
    {actionBar}
  </section>
);

export type PuColsVariant = 'c2' | 'c3' | 'list' | 'k2' | 'k3' | 'lk';

export const PuCols = ({
  variant,
  children,
  className,
}: {
  variant: PuColsVariant;
  children: ReactNode;
  className?: string;
}) => <div className={cx('pu-cols', variant, className)}>{children}</div>;

export const PuStack = ({
  children,
  fill = false,
  className,
}: {
  children: ReactNode;
  fill?: boolean;
  className?: string;
}) => <div className={cx('pu-stack', fill && 'fill', className)}>{children}</div>;

export interface PuFold {
  label: string;
  folded: boolean;
  onChange: (folded: boolean) => void;
}

export const PuSection = ({
  title,
  head,
  meta,
  fold,
  children,
  grow = true,
  split = false,
  disabled = false,
  className,
  bodyClassName,
  labelId,
  label,
}: {
  title?: ReactNode;
  head?: ReactNode;
  meta?: ReactNode;
  fold?: PuFold;
  children?: ReactNode;
  grow?: boolean;
  split?: boolean;
  disabled?: boolean;
  className?: string;
  bodyClassName?: string;
  labelId?: string;
  label?: string;
}) => {
  if (fold?.folded === true) {
    return (
      <section className={cx('pu-card is-folded', className)} aria-label={fold.label}>
        <button
          type="button"
          className="pu-fold-strip"
          aria-label={t.fold.open(fold.label)}
          title={t.fold.open(fold.label)}
          onClick={() => {
            fold.onChange(false);
          }}
        >
          <i>
            <PuIcon name="chevr" />
          </i>
        </button>
      </section>
    );
  }

  const hasHead =
    title !== undefined || head !== undefined || meta !== undefined || fold !== undefined;

  return (
    <section
      className={cx('pu-card', disabled && 'is-off', className)}
      aria-labelledby={labelId}
      aria-label={labelId === undefined ? label : undefined}
      aria-disabled={disabled || undefined}
    >
      {hasHead && (
        <div className="pu-card-head">
          {title !== undefined && <h2 id={labelId}>{title}</h2>}
          {head}
          {meta !== undefined && <div className="meta">{meta}</div>}
          {fold !== undefined && (
            <button
              type="button"
              className="pu-fold-btn"
              aria-label={t.fold.fold(fold.label)}
              title={t.fold.fold(fold.label)}
              onClick={() => {
                fold.onChange(true);
              }}
            >
              <PuIcon name="foldl" />
            </button>
          )}
        </div>
      )}
      <div className={cx('pu-card-body', grow && 'grow', split && 'split', bodyClassName)}>
        {children}
      </div>
    </section>
  );
};

export interface PuBandItem {
  label: ReactNode;
  value: ReactNode;
  wide?: boolean;
}

export const PuBand = ({
  icon = 'file',
  title,
  no,
  items,
  grid,
  label,
}: {
  icon?: PuIconName;
  title?: ReactNode;
  no?: ReactNode;
  items: readonly PuBandItem[];
  grid?: 3 | 4;
  label?: string;
}) => (
  <div
    className={cx('pu-band', grid !== undefined && 'grid', grid === 4 && 'c4')}
    role="group"
    aria-label={label}
  >
    {title !== undefined && (
      <span className="t">
        <PuIcon name={icon} />
        {title}
      </span>
    )}
    {no !== undefined && <span className="no">{no}</span>}
    {items.map((item, index) => (
      <span key={index} className={cx('kv', item.wide === true && 'wide')}>
        <span>{item.label}</span>
        <b>{item.value}</b>
      </span>
    ))}
  </div>
);

export type PuTone = 'info' | 'warn' | 'bad' | 'ok';

const TONE_ICON: Record<PuTone, PuIconName> = { info: 'info', warn: 'warn', bad: 'bad', ok: 'ok' };

/** 안내 줄(규칙 9): 정보 파랑 · 주의 노랑 · 오류 빨강 · 완료 초록, 한 줄 모양. */
export const PuNote = ({
  tone = 'info',
  children,
  action,
  id,
  live,
}: {
  tone?: PuTone;
  children: ReactNode;
  action?: ReactNode;
  id?: string;
  live?: boolean;
}) => (
  <div
    id={id}
    className={cx('pu-note', tone !== 'info' && tone)}
    role={tone === 'bad' ? 'alert' : live === true ? 'status' : undefined}
  >
    <PuIcon name={TONE_ICON[tone]} />
    <span className="text">{children}</span>
    {action !== undefined && <span className="act">{action}</span>}
  </div>
);

export const PuEmpty = ({
  icon = 'list',
  title,
  hint,
  children,
}: {
  icon?: PuIconName;
  title: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}) => (
  <div className="pu-empty" role="status">
    <PuIcon name={icon} />
    <b>{title}</b>
    {hint !== undefined && <span>{hint}</span>}
    {children}
  </div>
);

export type PuChipTone = 'idle' | 'info' | 'ok' | 'warn' | 'bad';

/** 상태 칩(규칙 10): 진행 중 파랑 · 대기 회색 · 완료/합격 초록 · 보류/주의 노랑 · 불량/불합격 빨강. */
export const PuChip = ({ tone = 'idle', children }: { tone?: PuChipTone; children: ReactNode }) => (
  <span className={cx('pu-chip', tone !== 'idle' && tone)}>{children}</span>
);

export const PuCount = ({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: 'primary';
}) => <span className={cx('pu-count', tone)}>{children}</span>;

export type PuButtonVariant = 'default' | 'primary' | 'danger' | 'ghost';

export interface PuButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: PuButtonVariant;
  size?: 'md' | 'sm';
  icon?: PuIconName;
}

export const PuButton = ({
  variant = 'default',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: PuButtonProps) => (
  <button
    // eslint-disable-next-line react/button-has-type -- 기본은 button, 부르는 쪽이 submit 을 줄 수 있다.
    type={type}
    className={cx('pu-btn', variant !== 'default' && variant, size === 'sm' && 'sm', className)}
    {...rest}
  >
    {icon !== undefined && <PuIcon name={icon} />}
    {children}
  </button>
);

export const PuRemoveButton = ({
  label,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { label?: string }) => (
  <button
    type="button"
    className="pu-btn x"
    aria-label={label ?? t.remove}
    title={label ?? t.remove}
    {...rest}
  >
    <PuIcon name="x" />
  </button>
);

export const PuActionBar = ({
  lead,
  children,
  label,
}: {
  lead?: ReactNode;
  children?: ReactNode;
  label?: string;
}) => (
  <div className="pu-actionbar" role="region" aria-label={label}>
    {lead !== undefined && <div className="lead">{lead}</div>}
    {children}
  </div>
);

export interface PuFlowStep {
  label: ReactNode;
  done?: boolean;
  onGo?: () => void;
  disabled?: boolean;
}

export const PuFlow = ({
  steps,
  current,
  label,
}: {
  steps: readonly PuFlowStep[];
  current: number;
  label: string;
}) => (
  <div className="pu-flow" role="list" aria-label={label}>
    {steps.map((step, index) => {
      const isNow = index === current;
      const isDone = step.done === true && !isNow;
      const cls = cx('st', isNow && 'is-now', isDone && 'is-done');
      const mark = isDone ? '✓' : String(index + 1);

      return (
        <span key={index} role="listitem" style={{ display: 'contents' }}>
          {index > 0 && (
            <span className="sep" aria-hidden>
              ›
            </span>
          )}
          {step.onGo !== undefined && !isNow ? (
            <button type="button" className={cls} disabled={step.disabled} onClick={step.onGo}>
              <i>{mark}</i>
              {step.label}
            </button>
          ) : (
            <span className={cls} aria-current={isNow ? 'step' : undefined}>
              <i>{mark}</i>
              {step.label}
            </span>
          )}
        </span>
      );
    })}
  </div>
);

export const PuKv = ({
  items,
  cols2 = false,
}: {
  items: readonly { label: ReactNode; value: ReactNode }[];
  cols2?: boolean;
}) => (
  <dl className={cx('pu-kv', cols2 && 'cols2')}>
    {items.map((item, index) => (
      <span key={index} style={{ display: 'contents' }}>
        <dt>{item.label}</dt>
        <dd>{item.value}</dd>
      </span>
    ))}
  </dl>
);

export { cx as puCx };
