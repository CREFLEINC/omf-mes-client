import { Chip, Icon, type ChipStatus } from '@crefle/web-ui';
import { messages, type ReasonDetail } from '@omf-mes/i18n';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { CountChip as SharedCountChip } from '../../patterns/count-chip';
import type { AutoWorkOrderStateCode } from './types';
import type { ProcessState, WorklistReasonItem } from './worklist-model';

const t = messages.erpWorkOrderFlow;

export const STATE_TONE: Record<ProcessState, ChipStatus> = {
  BEFORE_PLAN: 'idle',
  ACTION_REQUIRED: 'warning',
  RELEASE_PENDING: 'success',
  RELEASED: 'info',
  CANCELLED: 'error',
};

const isKnownState = (state: string): state is ProcessState => Object.hasOwn(STATE_TONE, state);

export const ProcessStateChip = ({ state }: { state: string }) => (
  <Chip variant="status" size="sm" status={isKnownState(state) ? STATE_TONE[state] : 'idle'}>
    {isKnownState(state) ? t.status[state] : state}
  </Chip>
);

export const ProcessStateBadge = ({ state }: { state: string }) => (
  <span
    className="process-state-badge"
    data-tone={isKnownState(state) ? STATE_TONE[state] : 'idle'}
  >
    <span className="process-state-badge-dot" aria-hidden="true" />
    {isKnownState(state) ? t.status[state] : state}
  </span>
);

type KnownReason = Exclude<keyof typeof t.reasonHelp & keyof typeof t.reasons, 'unknown'>;

const isKnownReason = (code: string): code is KnownReason =>
  code !== 'more' && code !== 'unknown' && Object.hasOwn(t.reasonHelp, code);

export const reasonLabel = (code: string): string =>
  isKnownReason(code) ? t.reasons[code] : t.reasons.unknown(code);

export const reasonHelpText = (
  reasons: readonly WorklistReasonItem[],
  detail: ReasonDetail = {},
): string =>
  reasons
    .map(({ code, workOrderCount }) =>
      isKnownReason(code)
        ? t.reasonHelp[code]({
            ...detail,
            ...(workOrderCount === undefined ? {} : { workOrderCount }),
          })
        : t.reasonHelp.unknown(),
    )
    .join('\n');

const HELP_OPEN_DELAY_MS = 400;
const HELP_EDGE_PX = 8;

const ReasonHelpBubble = ({ anchor, lines }: { anchor: HTMLElement; lines: string[] }) => {
  const bubbleRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (bubble === null) return;
    const rect = anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = bubble;
    const fitsBelow = rect.bottom + HELP_EDGE_PX + height <= window.innerHeight;
    const fitsAbove = rect.top - HELP_EDGE_PX - height >= 0;
    const top =
      fitsBelow || !fitsAbove ? rect.bottom + HELP_EDGE_PX : rect.top - HELP_EDGE_PX - height;
    const centered = rect.left + rect.width / 2 - width / 2;
    bubble.style.top = `${String(top)}px`;
    bubble.style.left = `${String(Math.min(Math.max(HELP_EDGE_PX, centered), window.innerWidth - width - HELP_EDGE_PX))}px`;
  }, [anchor]);
  return createPortal(
    <span ref={bubbleRef} role="tooltip" className="reason-help-bubble">
      {lines.map((line, index) => (
        <span key={index}>{line}</span>
      ))}
    </span>,
    document.body,
  );
};

const useHelpHover = () => {
  const helpId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const focused = useRef(false);
  const [open, setOpen] = useState(false);
  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), HELP_OPEN_DELAY_MS);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [open]);
  const triggerProps = {
    ref: buttonRef,
    type: 'button' as const,
    'aria-describedby': helpId,
    onMouseEnter: show,
    onMouseLeave: () => {
      if (!focused.current) hide();
    },
    onFocus: () => {
      focused.current = true;
      show();
    },
    onBlur: () => {
      focused.current = false;
      hide();
    },
    onKeyDown: (event: { key: string }) => {
      if (event.key === 'Escape') hide();
    },
  };
  const renderHelp = (lines: string[]) => (
    <>
      {open && buttonRef.current !== null && (
        <ReasonHelpBubble anchor={buttonRef.current} lines={lines} />
      )}
      <span id={helpId} className="visually-hidden">
        {lines.join(' ')}
      </span>
    </>
  );
  return { triggerProps, renderHelp };
};

export const ReasonChips = ({
  reasons,
  detail,
}: {
  reasons: readonly WorklistReasonItem[];
  detail?: ReasonDetail;
}) => {
  const { triggerProps, renderHelp } = useHelpHover();
  const first = reasons[0];
  if (first === undefined) return null;
  const help = reasonHelpText(reasons, detail).split('\n');
  return (
    <>
      <button {...triggerProps} className="reason-chips">
        <Chip variant="status" size="sm" status="warning">
          {reasonLabel(first.code)}
        </Chip>
        {reasons.length > 1 && (
          <Chip variant="status" size="sm" status="idle">
            {t.reasons.more(reasons.length - 1)}
          </Chip>
        )}
        <span className="info-mark" aria-hidden="true">
          ⓘ
        </span>
      </button>
      {renderHelp(help)}
    </>
  );
};

const AutoReleaseFailed = ({ errorText }: { errorText: string | undefined }) => {
  const { triggerProps, renderHelp } = useHelpHover();
  const help = [...(errorText === undefined ? [] : [errorText]), t.list.autoRelease.retryLater];
  return (
    <>
      <button {...triggerProps} className="auto-release-mark" data-state="FAILED">
        <Icon name="error" size={16} aria-hidden />
        {t.list.autoRelease.failed}
      </button>
      {renderHelp(help)}
    </>
  );
};

export const AutoReleaseMark = ({
  state,
  errorText,
}: {
  state: AutoWorkOrderStateCode;
  errorText?: string;
}) =>
  state === 'RUNNING' ? (
    <span className="auto-release-mark" data-state="RUNNING" role="status">
      <span className="auto-release-spinner" aria-hidden="true" />
      {t.list.autoRelease.running}
    </span>
  ) : (
    <AutoReleaseFailed errorText={errorText} />
  );

export const CountChip = ({
  state,
  label,
  selected,
  onSelect,
}: {
  state: ProcessState;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) => (
  <SharedCountChip tone={STATE_TONE[state]} label={label} selected={selected} onSelect={onSelect} />
);
