import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const CUT_HINT_DELAY_MS = 80;
const EDGE_PX = 6;

const CUT_TEXT_SELECTOR = '[data-cut-text]';

const isCut = (box: HTMLElement): boolean => {
  const target = box.querySelector<HTMLElement>(CUT_TEXT_SELECTOR) ?? box;
  return target.scrollWidth > target.clientWidth;
};

export const HintBubble = ({ anchor, text }: { anchor: HTMLElement; text: string }) => {
  const bubbleRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (bubble === null) return;
    const rect = anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = bubble;
    const fitsBelow = rect.bottom + EDGE_PX + height <= window.innerHeight;
    const top = fitsBelow ? rect.bottom + EDGE_PX : Math.max(EDGE_PX, rect.top - EDGE_PX - height);
    const left = Math.min(Math.max(EDGE_PX, rect.left), window.innerWidth - width - EDGE_PX);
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

export interface CutHintProps {
  text: string;
  className?: string;
  always?: boolean;
  delay?: number;
  children: ReactNode;
}

export const CutHint = ({
  text,
  className,
  always = false,
  delay = CUT_HINT_DELAY_MS,
  children,
}: CutHintProps) => {
  const boxRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const clearTimer = (): void => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    timer.current = null;
  };
  const close = (): void => {
    clearTimer();
    setIsOpen(false);
  };

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (!isOpen) return;
    const onScroll = (): void => setIsOpen(false);
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [isOpen]);

  return (
    <span
      ref={boxRef}
      className={className}
      data-cut-hint
      onMouseEnter={(event) => {
        clearTimer();
        if (!always && !isCut(event.currentTarget)) return;
        if (delay <= 0) {
          setIsOpen(true);
          return;
        }
        timer.current = setTimeout(() => setIsOpen(true), delay);
      }}
      onMouseLeave={close}
    >
      {children}
      {isOpen && boxRef.current !== null && <HintBubble anchor={boxRef.current} text={text} />}
    </span>
  );
};
