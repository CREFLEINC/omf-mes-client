import { Icon, Tooltip } from '@crefle/web-ui';
import { useState, type SyntheticEvent } from 'react';

const SIDE_ROOM_PX = 22 * 16 + 16;

type Placement = 'right' | 'left' | 'top' | 'bottom';

export const InfoTip = ({ text, placement }: { text: string; placement?: Placement }) => {
  const [side, setSide] = useState<Placement>(placement ?? 'right');
  const pickSide = (event: SyntheticEvent<HTMLElement>): void => {
    if (placement !== undefined) return;
    const { left, right } = event.currentTarget.getBoundingClientRect();
    const bounds = event.currentTarget.closest('dialog')?.getBoundingClientRect() ?? {
      left: 0,
      right: window.innerWidth,
    };
    if (right + SIDE_ROOM_PX <= bounds.right) setSide('right');
    else if (left - SIDE_ROOM_PX >= bounds.left) setSide('left');
    else setSide(bounds.right - right >= left - bounds.left ? 'right' : 'left');
  };

  return (
    <Tooltip
      className="info-tip-anchor"
      placement={side}
      content={text}
      onMouseEnter={pickSide}
      onFocus={pickSide}
    >
      <button type="button" className="info-tip" aria-label={text}>
        <Icon name="info" size={16} aria-hidden />
      </button>
    </Tooltip>
  );
};

export const InfoLabel = ({
  htmlFor,
  label,
  info,
  required = false,
}: {
  htmlFor: string;
  label: string;
  info: string;
  required?: boolean;
}) => (
  <span className="info-label">
    <label className="field-label" htmlFor={htmlFor}>
      {label}
    </label>
    {required && (
      <span className="required-mark" aria-hidden="true">
        *
      </span>
    )}
    <InfoTip text={info} />
  </span>
);
