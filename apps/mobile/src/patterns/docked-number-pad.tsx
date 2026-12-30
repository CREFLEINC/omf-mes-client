import { Keyboard } from '@capacitor/keyboard';
import { IconButton, NumberPad } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import './docked-number-pad.css';

export interface DockedNumberPadMove {
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  previousLabel: string;
  nextLabel: string;
}

export interface DockedNumberPadProps {
  head: string;
  fieldId?: string;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  move?: DockedNumberPadMove;
  allowDecimal?: boolean;
  max?: number;
  maxLength?: number;
  replaceOnFirstKey?: boolean;
}

export const DockedNumberPad = ({
  head,
  fieldId,
  value,
  onChange,
  onClose,
  move,
  allowDecimal,
  max,
  maxLength,
  replaceOnFirstKey = false,
}: DockedNumberPadProps) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const fresh = useRef(true);
  useEffect(() => {
    fresh.current = true;
  }, [fieldId]);

  const change = (next: string): void => {
    if (replaceOnFirstKey && fresh.current && value !== '' && next.startsWith(value)) {
      const typed = next.slice(value.length);
      const replaced = typed === '.' ? '0.' : typed;
      if (max !== undefined && Number(replaced) > max) return;
      fresh.current = false;
      onChange(replaced);
      return;
    }
    fresh.current = false;
    onChange(next);
  };

  useEffect(() => {
    const pad = padRef.current;

    if (pad === null) {
      return;
    }

    document.documentElement.style.setProperty(
      '--docked-pad-height',
      `${String(pad.offsetHeight)}px`,
    );
  }, [head]);

  useEffect(() => {
    document.documentElement.setAttribute('data-docked-pad', '');

    return () => {
      document.documentElement.style.removeProperty('--docked-pad-height');
      document.documentElement.removeAttribute('data-docked-pad');
    };
  }, []);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const target = event.target;

      if (target instanceof Node && padRef.current?.contains(target) === true) {
        return;
      }

      onClose();
    };

    document.addEventListener('pointerdown', onDown);

    return () => {
      document.removeEventListener('pointerdown', onDown);
    };
  }, [onClose]);

  useEffect(() => {
    void Keyboard.hide().catch(() => undefined);
  }, []);

  useEffect(() => {
    const target = fieldId === undefined ? null : document.getElementById(fieldId);

    if (target !== null) {
      target.focus({ preventScroll: true });
    }

    const shown = target ?? document.activeElement;

    if (!(shown instanceof HTMLElement) || typeof shown.scrollIntoView !== 'function') {
      return;
    }

    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    shown.scrollIntoView({ block: 'end', behavior: reduced ? 'auto' : 'smooth' });
  }, [head, fieldId]);

  return (
    <div
      className="docked-pad"
      ref={padRef}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
    >
      <div className="docked-pad__top">
        <p className="docked-pad__head">{head}</p>
        <IconButton icon="close" size="md" aria-label={messages.common.close} onClick={onClose} />
      </div>
      <div className="docked-pad__row">
        {move === undefined ? null : (
          <IconButton
            icon="chevron_left"
            size="lg"
            aria-label={move.previousLabel}
            disabled={!move.canPrevious}
            onClick={move.onPrevious}
          />
        )}
        <NumberPad
          className={
            allowDecimal === true
              ? 'docked-pad__keys docked-pad__keys--decimal'
              : 'docked-pad__keys'
          }
          size="lg"
          value={value}
          onChange={change}
          onConfirm={onClose}
          allowDecimal={allowDecimal}
          // 바꿔 쓸 첫 키는 덧붙인 값(30→302)이 아니라 바꾼 값으로 상한을 본다 — 위 change 가 검사한다.
          max={replaceOnFirstKey && fresh.current && value !== '' ? undefined : max}
          maxLength={maxLength}
        />
        {move === undefined ? null : (
          <IconButton
            icon="chevron_right"
            size="lg"
            aria-label={move.nextLabel}
            disabled={!move.canNext}
            onClick={move.onNext}
          />
        )}
      </div>
    </div>
  );
};
