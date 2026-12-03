import { Button, type ButtonProps } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useLinkCandidates } from './queries';
import type { LinkKind, Registration } from './types';

const t = messages.stockDirectRegistration;

/** 알림과 단추 · 화면 끝 사이 간격(px). */
const EDGE_PX = 6;

/**
 * 꺼진 단추의 사유 알림. 표 칸 · 스크롤 상자가 자르지 않게 고정 위치로 그리고,
 * 그리는 자리는 단추가 든 열린 창(`<dialog>` — 맨 위 층이라 `body` 에 그리면 창 뒤 어두운 막 아래로 깔린다), 없으면 `body` 다.
 * 단추 아래에 열고, 아래가 모자라면 위로 연다. 모양은 잘린 글 힌트와 같다(`cut-hint-bubble`).
 */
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
  onClick: () => void;
}

/**
 * [발주 연결] · [작업지시 연결](omf-all-around#383). 이을 후보가 하나도 없으면 단추를 끄고,
 * 마우스를 올리면 왜 꺼졌는지 보인다. 후보는 연결 창과 같은 질의(같은 캐시)다 — 받는 중 · 못 받음은 켜 두고 창에서 알린다.
 */
export const LinkButton = ({ row, kind, size, onClick }: LinkButtonProps) => {
  const candidates = useLinkCandidates(kind, row);
  const reasonId = useId();
  const boxRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const isPurchase = kind === 'purchaseOrder';
  const label = isPurchase ? t.actions.linkPurchaseOrder : t.actions.linkProductionOrder;
  const noCandidate = candidates.data !== undefined && candidates.data.length === 0;
  const reason = isPurchase ? t.link.noPurchaseOrder : t.link.noProductionOrder;

  /* 열린 채 표 · 창을 굴리면 알림이 단추를 떠나 엉뚱한 자리에 남는다 — 닫는다. */
  useEffect(() => {
    if (!isOpen) return;
    const onScroll = (): void => setIsOpen(false);
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [isOpen]);

  if (!noCandidate) {
    return (
      <Button size={size} onClick={onClick}>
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
      {/* 사유는 화면 낭독기에도 잇는다(C-4) — 마우스 알림은 눈으로 보는 사람의 것이다. */}
      <Button size={size} disabled aria-describedby={reasonId}>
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
