import { Button, type ButtonProps } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useLinkCandidates } from './queries';
import type { LinkKind, Registration } from './types';

const t = messages.stockDirectRegistration;

const EDGE_PX = 6;

const DisabledReason = ({ anchor, text }: { anchor: HTMLElement; text: string }) => {
  const bubbleRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (bubble === null) return;
    const rect = anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = bubble;
    const fitsBelow = rect.bottom + EDGE_PX + height <= window.innerHeight;
    const top = fitsBelow ? rect.bottom + EDGE_PX : Math.max(EDGE_PX, rect.top - EDGE_PX - height);
    const centered = rect.left + rect.width / 2 - width / 2;
    const left = Math.min(Math.max(EDGE_PX, centered), window.innerWidth - width - EDGE_PX);
    bubble.style.top = `${String(top)}px`;
    bubble.style.left = `${String(left)}px`;
  }, [anchor]);
  return createPortal(
    <span ref={bubbleRef} role="tooltip" className="cut-hint-bubble">
      {text}
    </span>,
    anchor.closest('dialog') ?? document.body,
  );
};

export interface LinkButtonProps {
  row: Registration;
  kind: LinkKind;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  onClick: () => void;
}

export const LinkButton = ({ row, kind, size, variant, onClick }: LinkButtonProps) => {
  const candidates = useLinkCandidates(kind, row);
  const reasonId = useId();
  const boxRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const isPurchase = kind === 'purchaseOrder';
  const label = isPurchase ? t.actions.linkPurchaseOrder : t.actions.linkProductionOrder;
  const noCandidate = candidates.data !== undefined && candidates.data.length === 0;
  const reason = isPurchase ? t.link.noPurchaseOrder : t.link.noProductionOrder;

  useEffect(() => {
    if (!isOpen) return;
    const onScroll = (): void => setIsOpen(false);
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [isOpen]);

  if (!noCandidate) {
    return (
      <Button size={size} variant={variant} onClick={onClick}>
        {label}
      </Button>
    );
  }
  return (
    <span
      ref={boxRef}
      className="stock-direct-registration-link-off"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
    >
      <Button size={size} variant={variant} disabled aria-describedby={reasonId}>
        {label}
      </Button>
      <span id={reasonId} className="visually-hidden">
        {reason}
      </span>
      {isOpen && boxRef.current !== null && (
        <DisabledReason anchor={boxRef.current} text={reason} />
      )}
    </span>
  );
};
